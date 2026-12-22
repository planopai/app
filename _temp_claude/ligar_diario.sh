#!/bin/bash
# 21/12/2026: liga o diario de mudancas (folga de numeracao) dentro da EMERGENCIA do PC 1.
# Uso: bash /mnt/c/PAI-Reserva/ligar_diario.sh
set -u
O=/opt/pai-reserva
F=$O/emergencia.sh
[ -f $F.antes_diario ] && { echo "JA INSTALADO antes (existe $F.antes_diario). Nada feito."; exit 0; }
cp -p $F $F.antes_diario || { echo "ERRO: nao consegui fazer o backup"; exit 1; }
php -r '
$f = "/opt/pai-reserva/emergencia.sh";
$s = file_get_contents($f);
$a1 = "date '"'"'+%Y-%m-%d %H:%M:%S'"'"' | tee \$L/teste_inicio.txt > \$L/reserva_inicio.txt\n";
$n1 = $a1 . "log \"2b) diario de mudancas: folga de numeracao e registro do que mudar no PC\"\n"
    . "DR=\$(php \$O/diario.php ligar 2>&1 | tr -s \" \\n\" \" \")\n"
    . "log \"   \$DR\"\n"
    . "echo \"\$DR\" | grep -q LIGADO || avisar \"ATENCAO: o diario de mudancas NAO ligou (\$DR). A reserva segue, mas a volta vai exigir conferencia manual da numeracao.\" urgent\n";
$a2 = "  rm -f /etc/pai-reserva/ATIVO /home2/pla48587/pai-logs/PAUSAR_ROTINAS\n";
$n2 = $a2 . "  php \$O/diario.php desligar >/dev/null 2>&1\n";
if (substr_count($s, $a1) !== 1 || substr_count($s, $a2) !== 1) { fwrite(STDERR, "ERRO: o emergencia.sh nao esta como esperado. Nada alterado.\n"); exit(1); }
file_put_contents($f, str_replace([$a1, $a2], [$n1, $n2], $s));
echo "emergencia.sh alterado\n";
' || { cp -p $F.antes_diario $F; rm -f $F.antes_diario; echo "Desfeito: emergencia.sh voltou ao original."; exit 1; }
bash -n $F || { cp -p $F.antes_diario $F; rm -f $F.antes_diario; echo "ERRO de sintaxe: emergencia.sh voltou ao original."; exit 1; }
echo "--- trechos novos:"
grep -n -A4 "2b) diario" $F
grep -n -B1 -A1 "diario.php desligar" $F
echo "--- preparar o banco do diario (uma vez):"
php $O/diario.php preparar
echo "--- situacao:"
php $O/diario.php status | head -3
echo "OK. Backup do original: $F.antes_diario"
