<?php
/**
 * ar_programacao.php (22/12/2026) - Programacao 01 como o Tharles definiu:
 *   velorio numa das 3 salas do Memorial (Sala 01/02/03) -> Ar 01 + Ar 03 a 22°C, 30 min antes; desliga no fim.
 *   (sai a alternancia 25°C de madrugada; velorio sem sala / fora do Memorial nao liga)
 *   aplicar : ?key=CHAVE_DO_CRON          desfazer: ?key=CHAVE_DO_CRON&desfazer=1
 * Copia em ar.php.antes_prog. Apagar este arquivo depois de usar.
 */
header('Content-Type: text/plain; charset=utf-8');
$f = __DIR__ . '/ar.php';
$bk = __DIR__ . '/ar.php.antes_prog';
$s = file_get_contents($f);
if (!preg_match("/const CRON_KEY\s*=\s*'([^']+)'/", $s, $m) || ($_GET['key'] ?? '') !== $m[1]) { echo "chave invalida\n"; exit; }
$key = $m[1];
if (!empty($_GET['desfazer'])) {
  if (!is_file($bk)) { echo "nao ha copia para desfazer\n"; exit; }
  copy($bk, $f) ? print("DESFEITO: ar.php voltou ao que era antes.\n") : print("ERRO ao desfazer\n");
  exit;
}
if (is_file($bk)) { echo "JA APLICADO antes (existe ar.php.antes_prog). Nada feito.\n"; exit; }

$t = [];
$t[] = [<<<'A'
const PRE_MIN     = 20;
A, <<<'B'
const PRE_MIN     = 30;   // 22/12/2026: 30 min antes (era 20)
B];
$t[] = [<<<'A'
  if ($h >= 0 && $h < 7) {
A, <<<'B'
  if (false && $h >= 0 && $h < 7) {   // 22/12/2026: sem alternancia de madrugada, 22°C sempre
B];
$t[] = [<<<'A'
    if (strtolower(trim((string)$r['realiza_velorio'])) !== 'sim') continue;
A, <<<'B'
    if (strtolower(trim((string)$r['realiza_velorio'])) !== 'sim') continue;
    if (!preg_match('/\bsala\s*0?[1-3]\b/i', (string)$r['sala_velorio'])) continue;   // 22/12/2026: so as 3 salas do Memorial
B];
foreach ($t as $i => [$a, $b]) {
  if (substr_count($s, $a) !== 1) { echo "ERRO: trecho " . ($i + 1) . " do ar.php nao esta como esperado. NADA foi alterado.\n"; exit; }
}
foreach ($t as [$a, $b]) $s = str_replace($a, $b, $s);
if (!copy($f, $bk)) { echo "ERRO: nao consegui guardar a copia. NADA foi alterado.\n"; exit; }
file_put_contents($f, $s);

$u = 'https://' . ($_SERVER['HTTP_HOST'] ?? 'api.planoassistencialintegrado.com.br') . rtrim(dirname($_SERVER['SCRIPT_NAME']), '/') . '/ar.php?acao=diag_auto&key=' . urlencode($key);
$r = @file_get_contents($u, false, stream_context_create(['http' => ['ignore_errors' => true, 'timeout' => 20]]));
if ($r === false) { echo "APLICADO (3 trechos). Copia: ar.php.antes_prog\nNao consegui conferir sozinho: abra ar.php?acao=diag_auto&key=... para ver.\n"; exit; }
$j = json_decode((string)$r, true);
if (empty($j['ok'])) {
  copy($bk, $f); unlink($bk);
  echo "ERRO: depois da alteracao o ar.php nao respondeu certo. VOLTEI ao que era.\nResposta: " . substr((string)$r, 0, 300) . "\n"; exit;
}
echo "APLICADO (3 trechos). Copia: ar.php.antes_prog\n";
echo "Agora (" . $j['agora'] . "): " . ($j['plano']['ligar'] ? 'LIGADO' : 'desligado') . " - " . $j['plano']['motivo'] . "\n";
if (!empty($j['velorio'])) echo "Velorio que vale agora: id {$j['velorio']['id']} ({$j['velorio']['sala']}) {$j['velorio']['inicio']} ate {$j['velorio']['fim']}, liga a partir de {$j['velorio']['liga_a_partir_de']}\n";
echo "OK\n";
