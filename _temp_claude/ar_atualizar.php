<?php
/**
 * ar_atualizar.php (22/12/2026) - aplica no ar.php: Ar 02 + Ar Sala 01 com "local", codigos so dos ares novos
 * (os que ja funcionam nao sao rebuscados) e o "local" no listar. Guarda copia em ar.php.antes_ar02.
 *   aplicar : ?key=CHAVE_DO_CRON
 *   desfazer: ?key=CHAVE_DO_CRON&desfazer=1
 * Apagar este arquivo depois de usar.
 */
header('Content-Type: text/plain; charset=utf-8');
$f = __DIR__ . '/ar.php';
$bk = __DIR__ . '/ar.php.antes_ar02';
$s = file_get_contents($f);
if (!preg_match("/const CRON_KEY\s*=\s*'([^']+)'/", $s, $m) || ($_GET['key'] ?? '') !== $m[1]) { echo "chave invalida\n"; exit; }

if (!empty($_GET['desfazer'])) {
  if (!is_file($bk)) { echo "nao ha copia para desfazer\n"; exit; }
  copy($bk, $f) ? print("DESFEITO: ar.php voltou ao original.\n") : print("ERRO ao desfazer\n");
  exit;
}
if (is_file($bk)) { echo "JA APLICADO antes (existe ar.php.antes_ar02). Nada feito.\n"; exit; }

$crlf = strpos($s, "\r\n") !== false;
$s = str_replace("\r\n", "\n", $s);
$t = [];
// 1) lista de aparelhos com local
$t[] = ["  'Ar 01' => ['sub'=>'eb1d74bf77523f7d0059ws', 'blaster'=>'eb8025ac8ab759cb13efr5'],
  'Ar 03' => ['sub'=>'eb4fe310b1d96851e9hiwa', 'blaster'=>'eb62aa4d247294ec4f629j'],
  'Ar 04' => ['sub'=>'eb61bd261a05bad2d3h5c2', 'blaster'=>'eb873f24144fa36512v4no'],
];",
"  // 22/12/2026: organizado por local. Controle 'Ar 02' tambem tem o 'Painel 01' (TV); controle 'Sala 01' tem a TV 'Sala 01' (TVs depois).
  'Ar 01'      => ['sub'=>'eb1d74bf77523f7d0059ws', 'blaster'=>'eb8025ac8ab759cb13efr5', 'local'=>'Memorial'],
  'Ar 02'      => ['sub'=>'eb652e18cd4f93011eh582', 'blaster'=>'eb69dc6960ac46c9c01d1j', 'local'=>'Memorial'],
  'Ar 03'      => ['sub'=>'eb4fe310b1d96851e9hiwa', 'blaster'=>'eb62aa4d247294ec4f629j', 'local'=>'Memorial'],
  'Ar 04'      => ['sub'=>'eb61bd261a05bad2d3h5c2', 'blaster'=>'eb873f24144fa36512v4no', 'local'=>'Memorial'],
  'Ar Sala 01' => ['sub'=>'eb1b22afc6b59dc96bqoza', 'blaster'=>'eb9d5edd58ba9182b6wtxi', 'local'=>'Sala 01'],
];"];
// 2) build_codes so para os nomes pedidos
$t[] = ["function build_codes(\$sid) {
  global \$ARES;",
"function build_codes(\$sid, \$nomes = null) {
  global \$ARES;"];
$t[] = ["  foreach (\$ARES as \$nome=>\$a) {
    \$rec=ir_record(\$sid,\$a['sub']);
    \$kd=ir_keydata(\$sid,\$rec);",
"  foreach (\$ARES as \$nome=>\$a) {
    if (\$nomes !== null && !in_array(\$nome, \$nomes, true)) continue;
    \$rec=ir_record(\$sid,\$a['sub']);
    if (!\$rec) continue;
    \$kd=ir_keydata(\$sid,\$rec);"];
// 3) cache: completa so os que faltam
$t[] = ["    \$c=json_decode(file_get_contents(CACHE_FILE),true);
    if (\$c) return \$c;",
"    \$c=json_decode(file_get_contents(CACHE_FILE),true);
    if (\$c) {
      global \$ARES;
      \$faltam = array_values(array_diff(array_keys(\$ARES), array_keys(\$c)));
      if (!\$faltam) return \$c;
      if (!\$sid) \$sid = login();
      foreach (build_codes(\$sid, \$faltam) as \$n => \$v) { if (!empty(\$v['botoes'])) \$c[\$n] = \$v; }
      @file_put_contents(CACHE_FILE, json_encode(\$c, JSON_UNESCAPED_SLASHES|JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT));
      return \$c;
    }"];
// 4) listar devolve o local
$t[] = ["        \$lista[] = ['nome'=>\$nome, 'ligado'=>\$s['ligado'] ?? null, 'temp'=>\$s['temp'] ?? null];",
"        \$lista[] = ['nome'=>\$nome, 'local'=>\$a['local'] ?? null, 'ligado'=>\$s['ligado'] ?? null, 'temp'=>\$s['temp'] ?? null];"];

foreach ($t as $i => [$a, $b]) {
  if (substr_count($s, $a) !== 1) { echo "ERRO: trecho " . ($i + 1) . " do ar.php nao esta como esperado. NADA foi alterado.\n"; exit; }
}
foreach ($t as [$a, $b]) $s = str_replace($a, $b, $s);
if ($crlf) $s = str_replace("\n", "\r\n", $s);
if (!copy($f, $bk)) { echo "ERRO: nao consegui guardar a copia. NADA foi alterado.\n"; exit; }
file_put_contents($f, $s);
// confere a sintaxe pedindo o listar ao proprio servidor
$u = 'https://' . ($_SERVER['HTTP_HOST'] ?? 'api.planoassistencialintegrado.com.br') . dirname($_SERVER['SCRIPT_NAME']) . '/ar.php?acao=listar';
$u = str_replace('//ar.php', '/ar.php', $u);
$r = @file_get_contents($u, false, stream_context_create(['http' => ['ignore_errors' => true, 'timeout' => 20]]));
if ($r === false) { echo "APLICADO (4 trechos). Copia: ar.php.antes_ar02\nNao consegui conferir sozinho: abra ar.php?acao=listar e veja se aparecem Ar 02 e Ar Sala 01.\n"; exit; }
$j = json_decode((string)$r, true);
if (empty($j['ok'])) {
  copy($bk, $f); unlink($bk);
  echo "ERRO: depois da alteracao o ar.php nao respondeu certo. VOLTEI o original.\nResposta: " . substr((string)$r, 0, 300) . "\n"; exit;
}
echo "APLICADO (4 trechos). Copia: ar.php.antes_ar02\nLista agora:\n";
foreach ($j['ares'] as $a) echo "  - {$a['nome']} ({$a['local']})\n";
echo "OK\n";
