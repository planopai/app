#!/bin/bash
# 22/12/2026: instala /opt/pai-reserva/voltar_arquivos.sh (arquivos novos do PC -> HostGator por FTP, na volta)
# e liga ele na volta_segura.sh. Nao muda nada na HostGator agora (o teste cria e apaga 1 arquivo de teste).
# Uso: wsl -d Ubuntu -u root bash /mnt/c/PAI-Reserva/instalar_voltar_arquivos.sh
set -u
O=/opt/pai-reserva
cat > $O/voltar_arquivos.sh <<'VA'
#!/bin/bash
# VOLTA DOS ARQUIVOS (22/12/2026): fotos, comprovantes, assinaturas e documentos enviados ao app DURANTE a reserva
# (gravados no PC, em api.../uploads) vao para a HostGator por FTP com criptografia (conta reserva@, raiz = uploads).
# Nao passa pelo PHP da HostGator (nao conta no limite de processos nem toma 429).
# Nunca sobrescreve: se o arquivo ja existe la com o mesmo tamanho, pula; com tamanho diferente, NAO mexe e avisa.
# Uso: voltar_arquivos.sh [listar | testar]
BASE=/home2/pla48587/api.planoassistencialintegrado.com.br/uploads
NETRC=/etc/pai-reserva/hg_ftp.netrc
HOST=ftp://br1068.hostgator.com.br
FEITO=/var/lib/pai-reserva/arquivos_enviados.txt
LOGF=/var/log/pai-reserva-arquivos-volta.log
lg() { echo "$(date '+%F %T') $*" >> $LOGF; echo "   $*"; }
url() { local p=$1; p=${p// /%20}; p=${p//#/%23}; echo "$HOST/$p"; }
tam_la() { curl -s -m 30 --ssl-reqd --netrc-file $NETRC -I "$(url "$1")" 2>/dev/null | tr -d '\r' | awk -F': ' 'tolower($1)=="content-length"{print $2}'; }
envia() { curl -s -m 300 --ssl-reqd --netrc-file $NETRC --ftp-create-dirs -T "$BASE/$1" "$(url "$1")"; }
[ -f $NETRC ] || { echo "ERRO: senha do FTP nao configurada ($NETRC)."; exit 1; }
if [ "${1:-}" = testar ]; then
  T=teste_reserva/teste_$(date +%s).txt
  mkdir -p $BASE/teste_reserva; echo "teste da volta dos arquivos $(date)" > $BASE/$T
  envia "$T" && S=$(tam_la "$T")
  L=$(stat -c %s "$BASE/$T")
  echo "   enviado: $T | tamanho la: ${S:-nada} | no PC: $L"
  curl -s -m 30 --ssl-reqd --netrc-file $NETRC "$HOST/" -Q "DELE $T" -Q "RMD teste_reserva" >/dev/null 2>&1
  rm -rf $BASE/teste_reserva
  [ "${S:-x}" = "$L" ] && { echo "   TESTE OK (arquivo de teste apagado dos dois lados)"; exit 0; } || { echo "   TESTE FALHOU"; exit 1; }
fi
INI=$(cat /var/lib/pai-reserva/reserva_inicio.txt 2>/dev/null)
[ -n "$INI" ] || { echo "ERRO: inicio da reserva nao registrado."; exit 1; }
touch $FEITO
cd $BASE || exit 1
LISTA=$(find . -type f -newermt "$INI" ! -name '*.pc1tmp' 2>/dev/null | sed 's#^\./##' | sort)
TOT=$(printf '%s' "$LISTA" | grep -c .)
echo "   arquivos criados no PC desde $INI: $TOT"
[ "${1:-}" = listar ] && { printf '%s\n' "$LISTA" | head -30 | sed 's/^/     /'; exit 0; }
ok=0; pul=0; dif=0; err=0
while IFS= read -r f; do
  [ -z "$f" ] && continue
  grep -qxF -- "$f" $FEITO && continue
  L=$(stat -c %s "$f"); S=$(tam_la "$f")
  if [ -n "$S" ]; then
    if [ "$S" = "$L" ]; then pul=$((pul+1)); echo "$f" >> $FEITO
    else dif=$((dif+1)); lg "DIFERENTE (nao mexi): $f (PC $L bytes, HostGator $S bytes)"; echo "$f" >> $FEITO; fi
    continue
  fi
  if envia "$f" && [ "$(tam_la "$f")" = "$L" ]; then ok=$((ok+1)); echo "$f" >> $FEITO
  else err=$((err+1)); lg "FALHOU: $f"; fi
  sleep 0.2
done <<< "$LISTA"
lg "arquivos: $ok enviados, $pul ja estavam la, $dif diferentes (nao mexi), $err com falha"
[ $err = 0 ]
VA
chmod 700 $O/voltar_arquivos.sh
bash -n $O/voltar_arquivos.sh || { echo "ERRO de sintaxe no voltar_arquivos.sh"; exit 1; }
# liga na volta segura: 1a passada antes de congelar; 2a passada congelado (o que entrou no meio); limpa a lista no fim
F=$O/volta_segura.sh
if grep -q voltar_arquivos $F; then echo "volta_segura.sh: ja envia os arquivos (nada a fazer)"; else
  cp -p $F $F.antes_arquivos
  cat > /tmp/va_patch.php <<'PHP'
<?php
$f = '/opt/pai-reserva/volta_segura.sh'; $s = file_get_contents($f);
$t = [
["TROCADO=0\n", "echo \"=== 3b) arquivos novos do PC -> HostGator (1a passada, por FTP)\"\nbash \$O/voltar_arquivos.sh || falha \"a volta dos arquivos falhou (veja /var/log/pai-reserva-arquivos-volta.log): nada foi alterado, o app segue no PC.\"\nTROCADO=0\n"],
["echo \"=== 6) trocando o endereco para a HostGator\"\n", "echo \"=== 5b) arquivos que entraram no meio (2a passada)\"\nbash \$O/voltar_arquivos.sh || avisar \"VOLTA: algum arquivo do PC nao foi para a HostGator. Ver /var/log/pai-reserva-arquivos-volta.log\" urgent\necho \"=== 6) trocando o endereco para a HostGator\"\n"],
["rm -f \$L/vigia_estado/voltou\n", "rm -f \$L/vigia_estado/voltou /var/lib/pai-reserva/arquivos_enviados.txt\n"],
];
foreach ($t as $i => [$a, $b]) if (substr_count($s, $a) !== 1) { fwrite(STDERR, "ERRO: volta_segura.sh trecho " . ($i + 1) . " nao esta como esperado.\n"); exit(1); }
foreach ($t as [$a, $b]) $s = str_replace($a, $b, $s);
file_put_contents($f, $s); echo "volta_segura.sh: " . count($t) . " trechos alterados\n";
PHP
  php /tmp/va_patch.php && bash -n $F || { cp -p $F.antes_arquivos $F; rm -f $F.antes_arquivos; echo "DESFEITO: volta_segura.sh voltou ao original."; exit 1; }
fi
echo "=================== TESTE DO FTP (cria 1 arquivo de teste na HostGator e apaga)"
bash $O/voltar_arquivos.sh testar
