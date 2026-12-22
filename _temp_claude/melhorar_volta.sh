#!/bin/bash
# 22/12/2026: 3 melhorias da volta, apos o teste real.
#  1) volta_auto.php: apaga e altera ANTES de inserir (item trocado na mesma posicao entra ja na 1a passada)
#  2) diario.php: folga de 20 numeros (era 100), calculada a partir do maior numero REAL (o salto nao acumula mais)
#  3) volta_segura.sh: limpa o diario ao fim de uma volta bem-sucedida (com copia guardada)
# E limpa agora o diario das reservas de 21 e 22/12 (com copia). Nao mexe na HostGator.
# Uso: wsl -d Ubuntu -u root bash /mnt/c/PAI-Reserva/melhorar_volta.sh
set -u
O=/opt/pai-reserva
B=/var/backups/pai-reserva; mkdir -p $B
[ -f $O/volta_auto.php.antes_ordem ] && { echo "JA INSTALADO antes (existe volta_auto.php.antes_ordem). Nada feito."; exit 0; }
grep -q reserva /var/lib/pai-reserva/modo_dns.json 2>/dev/null && { echo "PAROU: a reserva esta ligada agora. Rode depois da volta."; exit 1; }
cp -p $O/volta_auto.php $O/volta_auto.php.antes_ordem
cp -p $O/diario.php $O/diario.php.antes_folga
cp -p $O/volta_segura.sh $O/volta_segura.sh.antes_limpeza
desfaz() { cp -p $O/volta_auto.php.antes_ordem $O/volta_auto.php; cp -p $O/diario.php.antes_folga $O/diario.php; cp -p $O/volta_segura.sh.antes_limpeza $O/volta_segura.sh; rm -f $O/volta_auto.php.antes_ordem $O/diario.php.antes_folga $O/volta_segura.sh.antes_limpeza; echo "DESFEITO: os 3 arquivos voltaram ao original. $1"; exit 1; }
cat > /tmp/melhorar_volta.php <<'PHP'
<?php
function trocar($f, array $t) {
    $s = file_get_contents($f);
    foreach ($t as $i => [$a, $b]) if (substr_count($s, $a) !== 1) { fwrite(STDERR, "ERRO: " . basename($f) . " trecho " . ($i + 1) . " nao esta como esperado.\n"); exit(1); }
    foreach ($t as [$a, $b]) $s = str_replace($a, $b, $s);
    file_put_contents($f, $s); echo basename($f) . ": " . count($t) . " trecho(s) alterado(s)\n";
}
$O = '/opt/pai-reserva';
// 1) ordem: apagar -> alterar -> inserir (+ teste: codigo unico de teste cabe no tamanho do campo)
$t1a = <<<'A'
SELECT s.column_name c, k.data_type d FROM information_schema.statistics s
A;
$t1b = <<<'A'
SELECT s.column_name c, k.data_type d, k.character_maximum_length m FROM information_schema.statistics s
A;
$t2a = <<<'A'
        $uni[$r['c']] = in_array($r['d'], ['varchar', 'char', 'text', 'mediumtext', 'longtext'], true) ? 's' : 'n';
A;
$t2b = <<<'A'
        $uni[$r['c']] = in_array($r['d'], ['varchar', 'char', 'text', 'mediumtext', 'longtext'], true) ? max(8, min(255, (int) ($r['m'] ?: 255))) : 'n';   // 22/12: tamanho do campo
A;
$t3a = <<<'A'
($uni[$k] === 's' ? "CONCAT(IFNULL(" . q($k) . ",''),'-t" . mt_rand(1000, 9999) . "')" : 'NULL')
A;
$t3b = <<<'A'
(is_int($uni[$k]) ? "LEFT(CONCAT('t" . mt_rand(10000, 99999) . "-', IFNULL(" . q($k) . ",'')), " . $uni[$k] . ")" : 'NULL')
A;
trocar("$O/volta_auto.php", [[$t1a, $t1b], [$t2a, $t2b], [$t3a, $t3b], [
'                if ($porLinha) {
                    foreach ($ins as $ch) $sqls[$ch] = sqlInserir($alvo, $alvoDb, $t, $cols, [$rowsPc[$ch]]);
                } else foreach (array_chunk($ins, LOTE) as $l) $sqls[] = sqlInserir($alvo, $alvoDb, $t, $cols, array_map(fn($ch) => $rowsPc[$ch], $l));
                foreach ($upd as $ch) $sqls[$porLinha ? $ch : count($sqls)] = sqlAtualizar($alvo, $alvoDb, $t, $cols, $pk, $rowsPc[$ch]);
                foreach ($del as $ch) $sqls[$porLinha ? $ch : count($sqls)] = sqlApagar($alvo, $alvoDb, $t, $pk, json_decode($ch, true));
',
'                // 22/12/2026: apaga e altera ANTES de inserir (item trocado na mesma posicao: o antigo sai antes de o novo entrar)
                foreach ($del as $ch) $sqls[$porLinha ? $ch : count($sqls)] = sqlApagar($alvo, $alvoDb, $t, $pk, json_decode($ch, true));
                foreach ($upd as $ch) $sqls[$porLinha ? $ch : count($sqls)] = sqlAtualizar($alvo, $alvoDb, $t, $cols, $pk, $rowsPc[$ch]);
                if ($porLinha) {
                    foreach ($ins as $ch) $sqls[$ch] = sqlInserir($alvo, $alvoDb, $t, $cols, [$rowsPc[$ch]]);
                } else foreach (array_chunk($ins, LOTE) as $l) $sqls[] = sqlInserir($alvo, $alvoDb, $t, $cols, array_map(fn($ch) => $rowsPc[$ch], $l));
']]);
// 2) folga: 20 numeros a partir do maior numero real (PC) ou do proximo da HostGator
trocar("$O/diario.php", [
['const FOLGA_PEQ = 100,', 'const FOLGA_PEQ = 20,'],
['            $base = max($i[\'prox\'], $hgTab[$nome] ?? 0, 1);
',
'            // 22/12/2026: base = maior numero REAL no PC (nao o contador, que ficava adiantado de reservas anteriores) ou o proximo da HostGator
            $pcMax = count($i[\'pk\']) === 1 ? (int) valor($c, "SELECT IFNULL(MAX(" . q($i[\'pk\'][0]) . "),0)+1 FROM $tq") : $i[\'prox\'];
            $base = $h ? max($pcMax, $hgTab[$nome] ?? 0, 1) : max($i[\'prox\'], $pcMax, 1);   // sem ler a HostGator: fica com o maior (seguro)
']]);
// 3) volta segura limpa o diario no fim (se a sobra foi aplicada)
trocar("$O/volta_segura.sh", [
['  echo "$A2" | grep -q \'APLICAR: OK\' || avisar "VOLTA: a sobra de $S linhas nao foi aplicada. Conferir com o planejar." urgent
',
'  echo "$A2" | grep -q \'APLICAR: OK\' || { SOBRA_FALHOU=1; avisar "VOLTA: a sobra de $S linhas nao foi aplicada. Conferir com o planejar." urgent; }
'],
['php $O/diario.php desligar
',
'php $O/diario.php desligar
if [ "${SOBRA_FALHOU:-0}" = 0 ]; then   # 22/12/2026: diario limpo para a proxima reserva (copia guardada)
  mysqldump pai_reserva 2>/dev/null | gzip > /var/backups/pai-reserva/diario_$(date +%Y%m%d_%H%M%S).sql.gz
  mysql -e \'TRUNCATE TABLE pai_reserva.diario; TRUNCATE TABLE pai_reserva.folga; DELETE FROM pai_reserva.estado\' && echo "   diario limpo (copia em /var/backups/pai-reserva)"
else echo "   diario MANTIDO (a sobra nao foi aplicada): conferir com o planejar antes de limpar"; fi
']]);
PHP
php /tmp/melhorar_volta.php || desfaz "Nenhum trecho foi alterado."
php -l $O/volta_auto.php >/dev/null && php -l $O/diario.php >/dev/null && bash -n $O/volta_segura.sh || desfaz "Erro de sintaxe."
echo "Sintaxe OK nos 3 arquivos."
echo "=================== TESTE DO DIARIO (copias de teste no PC)"
php $O/diario.php testar | tee /tmp/t_diario.txt
grep -q 'TESTE OK' /tmp/t_diario.txt || desfaz "O teste do diario nao passou."
echo "=================== TESTE DO MOTOR DA VOLTA (copias de teste no PC, nao toca a HostGator)"
php $O/volta_auto.php testar | tee /tmp/t_volta.txt
grep -q 'TESTE OK' /tmp/t_volta.txt || desfaz "O teste do motor nao passou."
echo "=================== LIMPANDO O DIARIO DAS RESERVAS DE 21 E 22/12"
if php $O/diario.php status | grep -q 'diario: desligado'; then
  F=$B/diario_$(date +%Y%m%d_%H%M%S).sql.gz
  mysqldump pai_reserva 2>/dev/null | gzip > $F
  mysql -e 'TRUNCATE TABLE pai_reserva.diario; TRUNCATE TABLE pai_reserva.folga; DELETE FROM pai_reserva.estado'
  echo "diario limpo (copia em $F)"
else echo "diario esta LIGADO: nao limpei (rode de novo depois da volta)"; fi
php $O/diario.php status
echo "OK. Backups: volta_auto.php.antes_ordem, diario.php.antes_folga, volta_segura.sh.antes_limpeza"
