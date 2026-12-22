#!/bin/bash
# 22/12/2026: teste da volta dos arquivos SEM trocar de servidor. Usa uma copia de uma foto real, apaga tudo no fim.
# Uso: wsl -d Ubuntu -u root bash /mnt/c/PAI-Reserva/teste_arquivos.sh
set -u
O=/opt/pai-reserva
BASE=/home2/pla48587/api.planoassistencialintegrado.com.br/uploads
NETRC=/etc/pai-reserva/hg_ftp.netrc
HOST=ftp://br1068.hostgator.com.br
ORIG=$(ls -t $BASE/coroas/*.jpg $BASE/coroas/*.jpeg $BASE/coroas/*.png $BASE/acoes_fotos/*.jpg 2>/dev/null | head -n 1)
[ -n "$ORIG" ] || { echo "ERRO: nenhuma foto real encontrada para copiar."; exit 1; }
INI=$(date -d '-30 seconds' '+%Y-%m-%d %H:%M:%S')
sleep 2
mkdir -p $BASE/teste_reserva
NOME=teste_reserva/foto_teste_$(date +%s).${ORIG##*.}
cp "$ORIG" "$BASE/$NOME"
echo "1) foto de teste: $NOME ($(stat -c %s "$BASE/$NOME") bytes, copia de $(basename "$ORIG"))"
# copia do voltar_arquivos com o inicio da reserva fingido e uma lista de enviados separada
sed -e "s#^INI=.*#INI='$INI'#" -e "s#^FEITO=.*#FEITO=/tmp/teste_arquivos_feito.txt#" $O/voltar_arquivos.sh > /tmp/va_teste.sh
rm -f /tmp/teste_arquivos_feito.txt
echo "2) volta dos arquivos (reserva fingida desde $INI):"
bash /tmp/va_teste.sh
S=$(curl -s -m 30 --ssl-reqd --netrc-file $NETRC -I "$HOST/$NOME" | tr -d '\r' | awk -F': ' 'tolower($1)=="content-length"{print $2}')
L=$(stat -c %s "$BASE/$NOME")
echo "3) na HostGator: ${S:-NAO ACHOU} bytes | no PC: $L bytes"
echo "4) rodando de novo (tem que pular, sem enviar de novo):"
rm -f /tmp/teste_arquivos_feito.txt
bash /tmp/va_teste.sh
echo "5) limpando o teste dos dois lados"
curl -s -m 30 --ssl-reqd --netrc-file $NETRC "$HOST/" -Q "DELE $NOME" -Q "RMD teste_reserva" >/dev/null 2>&1
rm -rf $BASE/teste_reserva /tmp/va_teste.sh /tmp/teste_arquivos_feito.txt
D=$(curl -s -m 30 --ssl-reqd --netrc-file $NETRC -I "$HOST/$NOME" 2>/dev/null | grep -ci content-length)
echo "   na HostGator depois de apagar: $([ "$D" = 0 ] && echo apagado || echo AINDA_EXISTE)"
[ "${S:-x}" = "$L" ] && echo "RESULTADO: TESTE OK" || echo "RESULTADO: TESTE FALHOU"
