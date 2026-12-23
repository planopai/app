<?php
/**
 * ar_tvs.php (22/12/2026) - acrescenta as TVs das salas ao ar.php (controle Positivo / infravermelho):
 *   $TVS (sala + papel), codigos dos botoes em tv_codigos_cache.json, acoes tv_listar e tv_tecla.
 *   Nao altera nada do que os ares ja fazem. Copia em ar.php.antes_tvs.
 *   aplicar : ?key=CHAVE_DO_CRON          desfazer: ?key=CHAVE_DO_CRON&desfazer=1
 * Apagar este arquivo depois de usar.
 */
header('Content-Type: text/plain; charset=utf-8');
$f = __DIR__ . '/ar.php';
$bk = __DIR__ . '/ar.php.antes_tvs';
$s = file_get_contents($f);
if (!preg_match("/const CRON_KEY\s*=\s*'([^']+)'/", $s, $m) || ($_GET['key'] ?? '') !== $m[1]) { echo "chave invalida\n"; exit; }
if (!empty($_GET['desfazer'])) {
  if (!is_file($bk)) { echo "nao ha copia para desfazer\n"; exit; }
  copy($bk, $f) ? print("DESFEITO: ar.php voltou ao que era antes.\n") : print("ERRO ao desfazer\n");
  exit;
}
if (is_file($bk)) { echo "JA APLICADO antes (existe ar.php.antes_tvs). Nada feito.\n"; exit; }
$crlf = strpos($s, "\r\n") !== false;
$s = str_replace("\r\n", "\n", $s);

$t = [];
// 1) lista de TVs + funcoes (antes das funcoes da Tuya)
$t[] = [<<<'A'
function mobile_hash($data) {
A, <<<'B'
// 22/12/2026: TVs das salas pelo controle Positivo (infravermelho). sub = a TV no app Positivo, blaster = o controle fisico.
// Painel 01 fica no controle "Ar 02" (Memorial); a TV de dentro da Sala 01 fica no controle "Sala 01".
$TVS = [
  'PAINEL 01' => ['sub'=>'eb1957e3d518f0f6c7crd4', 'blaster'=>'eb69dc6960ac46c9c01d1j', 'sala'=>'SALA 01', 'papel'=>'painel'],
  'SALA 01'   => ['sub'=>'ebfad60d5fa755b488ytjy', 'blaster'=>'eb9d5edd58ba9182b6wtxi', 'sala'=>'SALA 01', 'papel'=>'dentro'],
];
const TV_CACHE_FILE  = __DIR__ . '/tv_codigos_cache.json';
const TV_ESTADO_FILE = __DIR__ . '/estado_tv.json';
const TV_TECLAS = ['power','volume_up','volume_down','mute','input','homepage','ok','back','menu',
                   'navigate_up','navigate_down','navigate_left','navigate_right','channel_up','channel_down'];

/** Codigos dos botoes de uma TV (busca na nuvem so na primeira vez; guarda em tv_codigos_cache.json). */
function tv_codes($sid, $nome) {
  global $TVS;
  $c = @json_decode(@file_get_contents(TV_CACHE_FILE), true);
  $c = is_array($c) ? $c : [];
  if (!empty($c[$nome]['botoes'])) return $c[$nome];
  $tv = $TVS[$nome];
  $rec = ir_record($sid, $tv['sub']);
  if (!$rec) throw new Exception('controle da TV nao encontrado na Positivo');
  $kd = ir_keydata($sid, $rec);
  $botoes = [];
  foreach (($kd['compressPulseList'] ?? []) as $b) {
    $exts = json_decode($b['exts'] ?? '{}', true);
    if (empty($exts['99999']) || empty($b['compressPulse'])) continue;
    $k = strtolower((string)($b['key'] ?? ($b['keyName'] ?? '')));
    if ($k === '') continue;
    $botoes[$k] = ['key' => $b['key'] ?? $k, 'head' => $exts['99999'], 'data' => $b['compressPulse']];
  }
  if (!$botoes) throw new Exception('a Positivo nao devolveu os botoes desta TV');
  $c[$nome] = ['blaster' => $tv['blaster'], 'sub' => $tv['sub'], 'botoes' => $botoes];
  @file_put_contents(TV_CACHE_FILE, json_encode($c, JSON_UNESCAPED_SLASHES|JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT));
  return $c[$nome];
}
function tv_ler_estado() {
  $j = @json_decode(@file_get_contents(TV_ESTADO_FILE), true);
  return is_array($j) ? $j : [];
}
/** Aperta um botao da TV. Guarda o ultimo botao (o infravermelho nao informa se a TV esta ligada). */
function tv_tecla($sid, $nome, $tecla) {
  $info = tv_codes($sid, $nome);
  if (!isset($info['botoes'][$tecla])) throw new Exception("a TV nao tem o botao $tecla");
  $ok = enviar_dp201($sid, $info['blaster'], $info['sub'], $info['botoes'][$tecla]);
  if ($ok) {
    $e = tv_ler_estado();
    $e[$nome] = ['ultima_tecla' => $tecla, 'em' => date('Y-m-d H:i:s')];
    @file_put_contents(TV_ESTADO_FILE, json_encode($e, JSON_UNESCAPED_UNICODE));
  }
  return $ok;
}

function mobile_hash($data) {
B];
// 2) rotas das TVs (antes do listar dos ares)
$t[] = [<<<'A'
    // listar: nomes + status (rápido, sem login)
A, <<<'B'
    // 22/12/2026: TVs das salas
    if ($acao === 'tv_listar') {
      $est = tv_ler_estado(); $lista = [];
      foreach ($TVS as $nome => $tv) {
        $lista[] = ['tv' => $nome, 'sala' => $tv['sala'], 'papel' => $tv['papel'],
                    'ultima_tecla' => $est[$nome]['ultima_tecla'] ?? null, 'em' => $est[$nome]['em'] ?? null];
      }
      echo json_encode(['ok' => true, 'tvs' => $lista, 'teclas' => TV_TECLAS], JSON_UNESCAPED_UNICODE); exit;
    }
    if ($acao === 'tv_tecla') {
      $nome = strtoupper(trim((string)($_GET['tv'] ?? '')));
      $tecla = strtolower(trim((string)($_GET['tecla'] ?? '')));
      if (!isset($TVS[$nome])) throw new Exception('TV invalida');
      if (!in_array($tecla, TV_TECLAS, true)) throw new Exception('botao invalido');
      $sid = login();
      $ok = tv_tecla($sid, $nome, $tecla);
      echo json_encode(['ok' => $ok, 'tv' => $nome, 'tecla' => $tecla], JSON_UNESCAPED_UNICODE); exit;
    }

    // listar: nomes + status (rápido, sem login)
B];
foreach ($t as $i => [$a, $b]) {
  if (substr_count($s, $a) !== 1) { echo "ERRO: trecho " . ($i + 1) . " do ar.php nao esta como esperado. NADA foi alterado.\n"; exit; }
}
foreach ($t as [$a, $b]) $s = str_replace($a, $b, $s);
if ($crlf) $s = str_replace("\n", "\r\n", $s);
if (!copy($f, $bk)) { echo "ERRO: nao consegui guardar a copia. NADA foi alterado.\n"; exit; }
file_put_contents($f, $s);

$base = 'https://' . ($_SERVER['HTTP_HOST'] ?? 'api.planoassistencialintegrado.com.br') . rtrim(dirname($_SERVER['SCRIPT_NAME']), '/') . '/ar.php';
$ctx = stream_context_create(['http' => ['ignore_errors' => true, 'timeout' => 20]]);
$r1 = @file_get_contents($base . '?acao=listar', false, $ctx);
$r2 = @file_get_contents($base . '?acao=tv_listar', false, $ctx);
if ($r1 === false || $r2 === false) { echo "APLICADO (2 trechos). Copia: ar.php.antes_tvs\nNao consegui conferir sozinho: abra ar.php?acao=tv_listar.\n"; exit; }
$j1 = json_decode((string)$r1, true); $j2 = json_decode((string)$r2, true);
if (empty($j1['ok']) || empty($j2['ok'])) {
  copy($bk, $f); unlink($bk);
  echo "ERRO: depois da alteracao o ar.php nao respondeu certo. VOLTEI ao que era.\nResposta: " . substr((string)($r2 ?: $r1), 0, 300) . "\n"; exit;
}
echo "APLICADO (2 trechos). Copia: ar.php.antes_tvs\nAres continuam: " . count($j1['ares']) . "\nTVs:\n";
foreach ($j2['tvs'] as $tv) echo "  - {$tv['tv']} ({$tv['sala']}, {$tv['papel']})\n";
echo "OK\n";
