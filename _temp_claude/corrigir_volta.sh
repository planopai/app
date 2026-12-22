#!/bin/bash
# 21/12/2026: conferencia da volta compara JSON pelo conteudo (o MySQL 5.7 da HostGator reformata colunas JSON).
# Uso: bash /mnt/c/PAI-Reserva/corrigir_volta.sh
set -u
F=/opt/pai-reserva/volta_auto.php
[ -f $F.antes_json ] && { echo "JA INSTALADO antes (existe $F.antes_json). Nada feito."; exit 0; }
cp -p $F $F.antes_json || { echo "ERRO: backup falhou"; exit 1; }
cat > /tmp/corrigir_volta.php <<'PHP'
<?php
$f = '/opt/pai-reserva/volta_auto.php';
$s = file_get_contents($f);
$a1 = '                if (($agora[$ch] ?? null) !== $esperado) throw new RuntimeException("conferencia falhou em $t $ch");';
$n1 = '                if (($agora[$ch] ?? null) !== $esperado) {
                    // 21/12/2026: impressao digital diferente; confere pelo conteudo (JSON lido como dado)
                    if ($esperado === null || !isset($agora[$ch]) || !mesmoConteudo(pc(), $srcDb, $alvo, $alvoDb, $t, $pk, $mp[\'cols\'], $ch)) throw new RuntimeException("conferencia falhou em $t $ch");
                    $rel[\'json_normalizado\'][] = "$t $ch";
                }';
$a2 = '// Le o diario: uma entrada por (tabela, chave)';
$n2 = '// 21/12/2026: compara uma linha do PC com a da HostGator coluna a coluna; JSON vale pelo conteudo
function jsonCanon($v) { if (is_array($v)) { if (array_keys($v) !== range(0, count($v) - 1)) ksort($v); foreach ($v as $k => $x) $v[$k] = jsonCanon($x); } return $v; }
function mesmoConteudo($pcConn, $pcDb, $hgConn, $hgDb, $t, $pk, $cols, $ch) {
    $a = linhasPor($pcConn, $pcDb, $t, $pk, [$ch])[$ch] ?? null;
    $b = linhasPor($hgConn, $hgDb, $t, $pk, [$ch])[$ch] ?? null;
    if (!$a || !$b) return false;
    foreach ($cols as $k) {
        $x = $a[$k] ?? null; $y = $b[$k] ?? null;
        if ($x === $y || (string)$x === (string)$y) continue;
        if ($x === null || $y === null) return false;
        $jx = json_decode((string)$x, true); $jy = json_decode((string)$y, true);
        if ($jx === null || $jy === null) return false;
        if (json_encode(jsonCanon($jx)) !== json_encode(jsonCanon($jy))) return false;
    }
    return true;
}

' . $a2;
if (substr_count($s, $a1) !== 1 || substr_count($s, $a2) !== 1 || strpos($s, 'function mesmoConteudo') !== false) { fwrite(STDERR, "ERRO: volta_auto.php nao esta como esperado. Nada alterado.\n"); exit(1); }
file_put_contents($f, str_replace([$a1, $a2], [$n1, $n2], $s));
echo "volta_auto.php alterado\n";
PHP
php /tmp/corrigir_volta.php || { cp -p $F.antes_json $F; rm -f $F.antes_json; echo "Desfeito."; exit 1; }
php -l $F >/dev/null || { cp -p $F.antes_json $F; rm -f $F.antes_json; echo "ERRO de sintaxe: voltou ao original."; exit 1; }
grep -q 'srcDb' $F || echo "ATENCAO: variavel srcDb nao encontrada"
echo "OK (sintaxe conferida). Backup: $F.antes_json"
