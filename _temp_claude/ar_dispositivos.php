<?php
/**
 * ar_dispositivos.php (22/12/2026) - SO LEITURA: lista os dispositivos da conta Positivo (nome + codigos),
 * para achar o "sub" (ar virtual) e o "blaster" (controle fisico) do Ar 02. Nao manda comando para nenhum ar.
 * Abrir: https://api.planoassistencialintegrado.com.br/ar_dispositivos.php?key=CHAVE_DO_CRON   (apagar depois de usar)
 */
unset($_GET['acao']);
ob_start();
require __DIR__ . '/ar.php';   // reaproveita login, assinatura e a lista $ARES (sem executar acao)
ob_end_clean();
header('Content-Type: application/json; charset=utf-8');
if (($_GET['key'] ?? '') !== CRON_KEY) { echo json_encode(['ok' => false, 'erro' => 'chave invalida']); exit; }

function chamar_tuya($action, $postData, $sid, $extra = [], $version = '1.0') {
  $params = [
    'a'=>$action,'appVersion'=>'1.1.6','appRnVersion'=>'5.14','channel'=>'oem',
    'deviceId'=>DEVICE_ID,'platform'=>'Linux','requestId'=>bin2hex(random_bytes(16)),
    'lang'=>'en','clientId'=>CLIENT_ID,'osSystem'=>'9','os'=>'Android',
    'timeZoneId'=>'America/Sao_Paulo','ttid'=>'sdk_tuya@'.CLIENT_ID,
    'et'=>'0.0.1','v'=>$version,'sdkVersion'=>'3.10.0','time'=>(string)time(),'sid'=>$sid,
  ] + $extra;
  $body = ''; $signData = $params;
  if ($postData !== null) {
    $json = json_encode($postData, JSON_UNESCAPED_SLASHES|JSON_UNESCAPED_UNICODE);
    $signData['postData'] = $json; $body = 'postData='.urlencode($json);
  }
  $params['sign'] = sign_params($signData);
  $ch = curl_init(ENDPOINT.'?'.http_build_query($params));
  curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER=>true, CURLOPT_POST=>true, CURLOPT_POSTFIELDS=>$body,
    CURLOPT_HTTPHEADER=>['User-Agent: '.USER_AGENT], CURLOPT_TIMEOUT=>20]);
  $r = curl_exec($ch); curl_close($ch);
  return json_decode($r, true);
}

try {
  $sid = login();
  $conhecidos = [];
  foreach ($ARES as $nome => $a) { $conhecidos[$a['sub']] = "$nome (sub)"; $conhecidos[$a['blaster']] = "$nome (controle)"; }
  $casas = chamar_tuya('tuya.m.location.list', null, $sid, [], '2.1');
  $out = ['ok' => true, 'casas' => []];
  foreach (($casas['result'] ?? []) as $c) {
    $gid = $c['groupId'] ?? ($c['id'] ?? null);
    if (!$gid) continue;
    $devs = chamar_tuya('tuya.m.my.group.device.list', null, $sid, ['gid' => $gid]);
    $rel  = chamar_tuya('tuya.m.my.group.device.relation.list', null, $sid, ['gid' => $gid]);
    $pai = [];
    foreach (($rel['result'] ?? []) as $r) {
      if (!empty($r['devId'])) $pai[$r['devId']] = $r['parentId'] ?? ($r['meshId'] ?? null);
    }
    $lista = [];
    foreach (($devs['result'] ?? []) as $d) {
      $id = $d['devId'] ?? '';
      $lista[] = [
        'nome' => $d['name'] ?? '', 'devId' => $id, 'categoria' => $d['category'] ?? ($d['categoryCode'] ?? ''),
        'pai' => $d['parentId'] ?? ($d['meshId'] ?? ($pai[$id] ?? null)),
        'online' => $d['isOnline'] ?? ($d['online'] ?? null),
        'ja_no_ar_php' => $conhecidos[$id] ?? null,
      ];
    }
    $out['casas'][] = ['casa' => $c['name'] ?? '', 'dispositivos' => $lista,
      'erro_lista' => empty($devs['result']) ? ($devs['errorCode'] ?? ($devs['errorMsg'] ?? 'vazio')) : null];
  }
  if (!$out['casas']) $out['erro_casas'] = $casas['errorCode'] ?? ($casas['errorMsg'] ?? 'sem casas');
  echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
} catch (Exception $e) {
  echo json_encode(['ok' => false, 'erro' => $e->getMessage()]);
}
