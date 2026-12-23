<?php
/**
 * ar_botoes.php (22/12/2026) - SO LEITURA: mostra os botoes que a conta Positivo tem gravados para
 * a TV da Sala 01 e o Painel 01 (e o Ar Sala 01, para comparar). Nao manda comando para nada.
 * Abrir: .../ar_botoes.php?key=CHAVE_DO_CRON    (apagar depois de usar)
 */
unset($_GET['acao']);
ob_start();
require __DIR__ . '/ar.php';
ob_end_clean();
header('Content-Type: application/json; charset=utf-8');
if (($_GET['key'] ?? '') !== CRON_KEY) { echo json_encode(['ok' => false, 'erro' => 'chave invalida']); exit; }
$alvos = [
  'TV Sala 01 (homenagens)' => 'ebfad60d5fa755b488ytjy',
  'Painel 01'               => 'eb1957e3d518f0f6c7crd4',
  'Ar Sala 01'              => 'eb1b22afc6b59dc96bqoza',
];
try {
  $sid = login();
  $out = ['ok' => true];
  foreach ($alvos as $nome => $sub) {
    $rec = ir_record($sid, $sub);
    if (!$rec) { $out[$nome] = ['erro' => 'sem registro de controle']; continue; }
    $kd = ir_keydata($sid, $rec);
    $botoes = [];
    foreach (($kd['compressPulseList'] ?? []) as $b) {
      $botoes[] = trim(($b['keyName'] ?? '') . (isset($b['key']) && ($b['key'] !== ($b['keyName'] ?? null)) ? ' [' . $b['key'] . ']' : ''));
    }
    $out[$nome] = ['tipo_controle' => $rec['devTypeId'] ?? null, 'marca_modelo' => $rec['brandName'] ?? ($rec['remoteName'] ?? null),
                   'qtd_botoes' => count($botoes), 'botoes' => $botoes];
  }
  echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
} catch (Exception $e) {
  echo json_encode(['ok' => false, 'erro' => $e->getMessage()]);
}
