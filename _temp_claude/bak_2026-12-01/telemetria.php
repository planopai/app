<?php
// 23/10/2026 (segurança): confere o login assinado (cookie pai_session) antes de usar os cookies pai_*. Ver /home2/pla48587/pai_sessao.php
if (is_file('/home2/pla48587/pai_sessao.php')) { include_once '/home2/pla48587/pai_sessao.php'; } elseif (PHP_SAPI !== 'cli') { $paiChavesSemSessao = @include '/home2/pla48587/pai-chaves.php'; if (is_array($paiChavesSemSessao) && strtolower(trim((string) ($paiChavesSemSessao['pai_sessao_modo'] ?? ''))) === 'exigir') { error_log('[PAI] pai_sessao.php ausente com pai_sessao_modo=exigir: acesso bloqueado em ' . basename((string) ($_SERVER['SCRIPT_FILENAME'] ?? ''))); if (!headers_sent()) { http_response_code(503); header('Content-Type: application/json; charset=utf-8'); header('Retry-After: 300'); } echo json_encode(['ok' => false, 'sucesso' => false, 'success' => false, 'erro' => 'Sistema em manutenção. Tente novamente em alguns minutos.', 'msg' => 'Sistema em manutenção. Tente novamente em alguns minutos.'], JSON_UNESCAPED_UNICODE); exit; } unset($paiChavesSemSessao); } // 23/10/2026: sem o pai_sessao.php e com o modo exigir, bloqueia em vez de liberar
// pai-chaves.php (22/10/2026): credenciais lidas do arquivo privado fora da pasta pública, mesmo padrão do informativo.php.
$PAI_CHAVES_FILE = '/home2/pla48587/pai-chaves.php';
$PAI_CONFIG = (is_file($PAI_CHAVES_FILE) && is_readable($PAI_CHAVES_FILE)) ? (require $PAI_CHAVES_FILE) : null;
if (!is_array($PAI_CONFIG)) {
  http_response_code(500);
  header('Content-Type: application/json; charset=utf-8');
  echo json_encode(['sucesso' => false, 'success' => false, 'erro' => 'Configuração do servidor indisponível.', 'msg' => 'Configuração do servidor indisponível.'], JSON_UNESCAPED_UNICODE);
  exit;
}
// telemetria.php
// Mantém telemetria funerária local + integra consultas iTrack/Intertrack.
//
// Ações locais existentes:
// GET  ?listar=1[&sepultamento_id=...&tipo=...]
// POST {"acao":"seed"}
// POST {"acao":"inserir", ...}
//
// Novas ações iTrack:
// GET ?itrack=listaveiculos[&salvar=1]
// GET ?itrack=historico&placa=ABC1234&inicio=20260514000000&fim=20260514235959[&salvar=1]
// GET ?itrack=distancia&placa=ABC1234&inicio=20260514000000&fim=20260514235959[&salvar=1]
// GET ?itrack=veiculos_cache
// GET ?itrack=historico_cache&placa=ABC1234
// GET ?itrack=distancia_cache&placa=ABC1234
//
// Novas ações para a tela atualizada:
// GET ?itrack=motoristas&periodo=1d|7d|30d
// GET ?itrack=motoristas&inicio=20260501000000&fim=20260515235959
// GET ?itrack=historico_veicular&periodo=1d|7d|30d[&placa=ABC1234][&atualizar=1]
// GET ?itrack=historico_veicular&inicio=20260501000000&fim=20260515235959[&placa=ABC1234][&atualizar=1]
//
// IMPORTANTE:
// 1) Não chame a iTrack diretamente pelo React.
// 2) Este arquivo está configurado SEM variáveis de ambiente.
// 3) Login iTrack via POST /api/loginService, conforme documentação.

header('Content-Type: application/json; charset=utf-8');

/* ============================================================
   CORS
   ============================================================ */
$allowedOrigins = [
  'https://app.planoassistencialintegrado.com.br',
  'https://pai.planoassistencialintegrado.com.br',
  'https://planoassistencialintegrado.com.br',
  'https://www.planoassistencialintegrado.com.br',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if (in_array($origin, $allowedOrigins, true)) {
  header("Access-Control-Allow-Origin: $origin");
  header("Access-Control-Allow-Credentials: true");
  header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
  header("Access-Control-Allow-Headers: Content-Type, X-Requested-With, Authorization");
  header("Vary: Origin");
}

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
  http_response_code(204);
  exit;
}

/* ============================================================
   NO-CACHE
   ============================================================ */
header('Cache-Control: no-cache, no-store, must-revalidate');
header('Pragma: no-cache');
header('Expires: 0');

/* ============================================================
   SESSÃO
   ============================================================ */
$sessionLifetime = 8 * 60 * 60;

ini_set('session.gc_maxlifetime', (string)$sessionLifetime);
ini_set('session.cookie_lifetime', (string)$sessionLifetime);

session_set_cookie_params([
  'lifetime' => $sessionLifetime,
  'path' => '/',
  'domain' => '.planoassistencialintegrado.com.br',
  'secure' => true,
  'httponly' => true,
  'samesite' => 'Lax',
]);

session_start();

/* ============================================================
   DB
   ============================================================ */
$servername = trim((string)($PAI_CONFIG['db_host'] ?? 'localhost'));
$username   = trim((string)($PAI_CONFIG['db_user'] ?? ''));
$password   = (string)($PAI_CONFIG['db_password'] ?? '');
$dbname     = trim((string)($PAI_CONFIG['db_name'] ?? ''));

try {
  $pdo = new PDO(
    "mysql:host=$servername;dbname=$dbname;charset=utf8mb4",
    $username,
    $password,
    [
      PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
      PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
      PDO::ATTR_EMULATE_PREPARES => false,
    ]
  );
} catch (PDOException $e) {
  responder(['erro' => true, 'msg' => 'Erro ao conectar ao banco.']);
}

/* ============================================================
   CONFIG iTRACK / INTERTRACK — SEM ENV
   ============================================================

   Dados informados:
   Empresa de rastreamento: Cdouradogps
   Usuário: planopai
   Senha: 123456

   A empresa fica refletida na URL base /cdouradogps.
   O login é POST em /api/loginService com JSON: usuario + senha.
*/
$ITRACK_BASE_URL   = 'https://www.itrack.com.br/cdouradogps';
$ITRACK_TOKEN_FIXO = '';
$ITRACK_EMPRESA    = 'Cdouradogps';
$ITRACK_USUARIO    = 'planopai';
$ITRACK_SENHA      = '123456';
$ITRACK_LOGIN_PATH = '/api/loginService';

/* ============================================================
   HELPERS GERAIS
   ============================================================ */
function responder($arr, int $httpCode = 200) {
  http_response_code($httpCode);
  echo json_encode($arr, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  exit;
}

function titlecase($s) {
  if (!is_string($s)) return $s;
  if (function_exists('mb_convert_case')) return mb_convert_case($s, MB_CASE_TITLE, 'UTF-8');
  return ucwords(strtolower($s));
}

function ensure_login() {
  if (!empty($_SESSION['usuario_nome'])) return;

  if (!empty($_COOKIE['pai_auth']) && $_COOKIE['pai_auth'] === '1') {
    $who = $_COOKIE['pai_user'] ?? $_COOKIE['pai_nome'] ?? $_COOKIE['user'] ?? null;
    if (!empty($who)) $_SESSION['usuario_nome'] = titlecase($who);
  }

  if (empty($_SESSION['usuario_nome'])) {
    responder(['erro' => true, 'msg' => 'Sessão expirada. Faça login novamente.'], 401);
  }
}

function asNull($v) {
  return isset($v) && $v !== '' ? $v : null;
}

function asFloatOrNull($v) {
  if ($v === '' || $v === null || !isset($v)) return null;
  return is_numeric($v) ? (float)$v : null;
}

function asIntOrNull($v) {
  if ($v === '' || $v === null || !isset($v)) return null;
  return is_numeric($v) ? (int)$v : null;
}

function json_or_null($v) {
  if ($v === null) return null;
  if (is_string($v)) return $v;
  return json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}

function is_valid_json_type_supported(PDO $pdo): bool {
  // Não usado diretamente; fica como referência.
  return true;
}

function placa_normalizada($placa) {
  $placa = strtoupper(trim((string)$placa));
  $placa = str_replace(' ', '', $placa);
  if (!preg_match('/^[A-Z]{3}-?[0-9A-Z][0-9][0-9A-Z][0-9]$/', $placa)) return null;
  return $placa;
}

function data_yyyymmddhhmmss($v) {
  $v = trim((string)$v);
  return preg_match('/^\d{14}$/', $v) ? $v : null;
}

function br_datetime_to_mysql($s) {
  $s = trim((string)$s);
  if ($s === '') return null;

  // dd/MM/yyyy HH:mm:ss
  if (preg_match('/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2}):(\d{2})$/', $s, $m)) {
    return "{$m[3]}-{$m[2]}-{$m[1]} {$m[4]}:{$m[5]}:{$m[6]}";
  }

  // yyyyMMddHHmmss
  if (preg_match('/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/', $s, $m)) {
    return "{$m[1]}-{$m[2]}-{$m[3]} {$m[4]}:{$m[5]}:{$m[6]}";
  }

  // yyyy-mm-dd hh:mm:ss
  if (preg_match('/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}$/', $s)) {
    return $s;
  }

  return null;
}

function mysql_datetime_to_yyyymmddhhmmss($s) {
  $s = trim((string)$s);
  if (preg_match('/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/', $s, $m)) {
    return "{$m[1]}{$m[2]}{$m[3]}{$m[4]}{$m[5]}{$m[6]}";
  }
  return data_yyyymmddhhmmss($s);
}

function date_to_yyyymmddhhmmss(DateTime $d) {
  return $d->format('YmdHis');
}

function periodo_para_range14($periodo = null, $inicioParam = null, $fimParam = null) {
  $inicio14 = data_yyyymmddhhmmss($inicioParam ?? '');
  $fim14 = data_yyyymmddhhmmss($fimParam ?? '');

  if ($inicio14 && $fim14) {
    return [$inicio14, $fim14, br_datetime_to_mysql($inicio14), br_datetime_to_mysql($fim14)];
  }

  $periodo = strtolower(trim((string)($periodo ?: '1d')));
  $dias = 1;

  if (in_array($periodo, ['7d', '7', '7dias', '7_dias', 'semana'], true)) {
    $dias = 7;
  } elseif (in_array($periodo, ['30d', '30', '30dias', '30_dias', 'mes', 'mês'], true)) {
    $dias = 30;
  } elseif (in_array($periodo, ['hoje', 'dia', '1d', '1', '24h'], true)) {
    $dias = 1;
  } else {
    $n = (int)preg_replace('/[^0-9]/', '', $periodo);
    if ($n > 0 && $n <= 365) $dias = $n;
  }

  $fim = new DateTime('now');
  $fim->setTime(23, 59, 59);

  $inicio = clone $fim;
  $inicio->modify('-' . ($dias - 1) . ' days');
  $inicio->setTime(0, 0, 0);

  return [date_to_yyyymmddhhmmss($inicio), date_to_yyyymmddhhmmss($fim), $inicio->format('Y-m-d H:i:s'), $fim->format('Y-m-d H:i:s')];
}

function distancia_metros_from_rows(array $rows) {
  $total = 0;

  foreach ($rows as $r) {
    if (isset($r['distancia_percorrida_m']) && is_numeric($r['distancia_percorrida_m'])) {
      $total += (float)$r['distancia_percorrida_m'];
    } elseif (isset($r['distanciaPercorrida']) && is_numeric($r['distanciaPercorrida'])) {
      $total += (float)$r['distanciaPercorrida'];
    }
  }

  return $total;
}

function distancia_km_from_posicoes(array $posicoes) {
  $pts = [];
  foreach ($posicoes as $p) {
    $lat = asFloatOrNull($p['latitude'] ?? null);
    $lng = asFloatOrNull($p['longitude'] ?? null);
    if ($lat === null || $lng === null) continue;
    $pts[] = ['lat' => $lat, 'lng' => $lng];
  }

  $dist = 0.0;
  for ($i = 1; $i < count($pts); $i++) {
    $dist += hav_km($pts[$i - 1]['lat'], $pts[$i - 1]['lng'], $pts[$i]['lat'], $pts[$i]['lng']);
  }
  return $dist;
}

/* ============================================================
   GEODÉSIA / ESTATÍSTICAS TELEMETRIA LOCAL
   ============================================================ */
function hav_km($lat1, $lng1, $lat2, $lng2) {
  $R = 6371;
  $dLat = deg2rad($lat2 - $lat1);
  $dLng = deg2rad($lng2 - $lng1);
  $a = sin($dLat / 2) ** 2 + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLng / 2) ** 2;
  return 2 * $R * asin(min(1, sqrt($a)));
}

function normalize_pts($raw) {
  if (!$raw) return [];

  if (is_string($raw)) {
    $tmp = json_decode($raw, true);
    if (json_last_error() === JSON_ERROR_NONE && is_array($tmp)) {
      $raw = $tmp;
    } else {
      return [];
    }
  }

  $out = [];

  foreach ($raw as $p) {
    $lat = isset($p['lat']) ? (float)$p['lat'] : (isset($p['latitude']) ? (float)$p['latitude'] : null);
    $lng = isset($p['lng']) ? (float)$p['lng'] : (isset($p['longitude']) ? (float)$p['longitude'] : null);

    if (!is_finite($lat) || !is_finite($lng)) continue;

    $tRaw = $p['t'] ?? $p['ts'] ?? $p['timestamp'] ?? null;
    $t = null;

    if ($tRaw !== null && $tRaw !== '') {
      $tRaw = (int)$tRaw;
      if ($tRaw >= 1000000000000) {
        $t = (int)round($tRaw / 1000);
      } else {
        $t = (int)$tRaw;
      }
    }

    if (isset($p['spd_ms'])) {
      $v = (float)$p['spd_ms'] * 3.6;
    } elseif (isset($p['spd_kmh'])) {
      $v = (float)$p['spd_kmh'];
    } elseif (isset($p['spd'])) {
      $v = (float)$p['spd'] * 3.6;
    } elseif (isset($p['v'])) {
      $v = (float)$p['v'];
    } else {
      $v = null;
    }

    if ($v !== null) {
      if (!is_finite($v) || $v < 0) $v = null;
      elseif ($v > 200) $v = 200.0;
    }

    $out[] = ['lat' => $lat, 'lng' => $lng, 't' => $t, 'v' => $v];
  }

  usort($out, fn($a, $b) => ($a['t'] ?? 0) <=> ($b['t'] ?? 0));
  return $out;
}

function stats_from_points($pts) {
  $n = count($pts);
  if ($n < 2) return [null, null, null, null];

  $dist = 0.0;
  $vmax = 0.0;

  for ($i = 1; $i < $n; $i++) {
    $p0 = $pts[$i - 1];
    $p1 = $pts[$i];

    $seg = hav_km($p0['lat'], $p0['lng'], $p1['lat'], $p1['lng']);
    $dist += $seg;

    if (!empty($p0['t']) && !empty($p1['t']) && $p1['t'] > $p0['t']) {
      $dt = $p1['t'] - $p0['t'];
      if ($dt >= 1) {
        $v_inst = $seg / ($dt / 3600);
        if (is_finite($v_inst) && $v_inst >= 0 && $v_inst <= 200) {
          $vmax = max($vmax, $v_inst);
        }
      }
    }

    if (isset($p1['v']) && is_finite($p1['v'])) {
      $vmax = max($vmax, (float)$p1['v']);
    }
  }

  $t0 = $pts[0]['t'] ?? null;
  $t1 = $pts[$n - 1]['t'] ?? null;
  $dur = ($t0 && $t1 && $t1 > $t0) ? max(1, $t1 - $t0) : null;
  $vmed = ($dur && $dur > 0) ? ($dist / ($dur / 3600)) : null;

  return [$dist, $dur, $vmed, $vmax];
}


function input_datetime_to_mysql($v) {
  $v = trim((string)$v);
  if ($v === '') return null;

  $mysql = br_datetime_to_mysql($v);
  if ($mysql) return $mysql;

  // ISO comum vindo do JavaScript: 2026-05-27T08:00:00 ou com milissegundos/timezone.
  try {
    $d = new DateTime($v);
    return $d->format('Y-m-d H:i:s');
  } catch (Exception $e) {
    return null;
  }
}

function input_datetime_to_14($v) {
  $mysql = input_datetime_to_mysql($v);
  if (!$mysql) return null;
  return mysql_datetime_to_yyyymmddhhmmss($mysql);
}

function timestamp_from_itrack_datetime($v) {
  $mysql = input_datetime_to_mysql($v);
  if (!$mysql) return null;
  $ts = strtotime($mysql);
  return $ts ? $ts : null;
}

function itrack_posicoes_from_json(array $json) {
  $item = $json['data'][0] ?? null;
  if (!is_array($item)) return [];
  return is_array($item['posicoes'] ?? null) ? $item['posicoes'] : [];
}

function pontos_from_itrack_posicoes(array $posicoes) {
  $out = [];

  foreach ($posicoes as $p) {
    if (!is_array($p)) continue;

    $lat = asFloatOrNull($p['latitude'] ?? null);
    $lng = asFloatOrNull($p['longitude'] ?? null);
    if ($lat === null || $lng === null) continue;

    $t = timestamp_from_itrack_datetime($p['dataHoraPosicao'] ?? ($p['data_hora_posicao'] ?? null));
    $vel = asFloatOrNull($p['velocidade'] ?? null);

    $item = [
      'lat' => $lat,
      'lng' => $lng,
      't' => $t,
      'v' => $vel,
    ];

    if (!empty($p['localizacao'])) $item['localizacao'] = $p['localizacao'];
    if (!empty($p['dataHoraPosicao'])) $item['label'] = $p['dataHoraPosicao'];

    $out[] = $item;
  }

  usort($out, fn($a, $b) => ($a['t'] ?? 0) <=> ($b['t'] ?? 0));
  return $out;
}

function find_itrack_veiculo_by_placa(array $veiculos, string $placa) {
  $placaNorm = placa_normalizada($placa);
  if (!$placaNorm) return null;

  foreach ($veiculos as $v) {
    if (!is_array($v)) continue;
    $p = placa_normalizada($v['placa'] ?? '');
    if ($p && $p === $placaNorm) return $v;
  }

  return null;
}

function veiculo_itrack_nome($v) {
  if (!is_array($v)) return null;

  $candidatos = [
    $v['descricaoVeiculo'] ?? null,
    $v['descricao_veiculo'] ?? null,
    $v['descricao'] ?? null,
    $v['descricaoCurta'] ?? null,
    $v['veiculo']['descricao'] ?? null,
    $v['veiculo']['descricaoCurta'] ?? null,
  ];

  foreach ($candidatos as $c) {
    $s = trim((string)$c);
    if ($s !== '') return $s;
  }

  return null;
}

function veiculo_itrack_id($v) {
  if (!is_array($v)) return null;
  return asIntOrNull($v['idVeiculo'] ?? ($v['id_veiculo'] ?? ($v['veiculo']['cod'] ?? null)));
}

function veiculo_itrack_rastreador($v) {
  if (!is_array($v)) return null;

  $candidatos = [
    $v['idRastreador'] ?? null,
    $v['id_rastreador'] ?? null,
    $v['rastreador']['idRastreador'] ?? null,
    $v['rastreador']['id_rastreador'] ?? null,
    $v['rastreador']['cod'] ?? null,
  ];

  foreach ($candidatos as $c) {
    $s = trim((string)$c);
    if ($s !== '') return $s;
  }

  return null;
}

function veiculo_itrack_motorista($v) {
  if (!is_array($v)) return null;

  $candidatos = [
    $v['nomeMotorista'] ?? null,
    $v['nome_motorista'] ?? null,
    $v['motorista'] ?? null,
    $v['nomeCondutor'] ?? null,
    $v['nome_condutor'] ?? null,
  ];

  foreach ($candidatos as $c) {
    $s = trim((string)$c);
    if ($s !== '' && strtolower($s) !== 'null' && strtolower($s) !== 'undefined') return $s;
  }

  return null;
}

function dist_row_from_itrack_distancia_json(array $json, string $placa) {
  $data = is_array($json['data'] ?? null) ? $json['data'] : [];
  $placaNorm = placa_normalizada($placa);

  foreach ($data as $d) {
    if (!is_array($d)) continue;
    $p = placa_normalizada($d['placa'] ?? $placa);
    if ($placaNorm && $p === $placaNorm) return $d;
  }

  return isset($data[0]) && is_array($data[0]) ? $data[0] : null;
}

function metros_from_dist_row($row) {
  if (!is_array($row)) return null;

  $candidatos = [
    $row['distanciaPercorrida'] ?? null,
    $row['distancia_percorrida_m'] ?? null,
  ];

  foreach ($candidatos as $c) {
    if (is_numeric($c)) return (int)round((float)$c);
  }

  if (isset($row['distancia_percorrida_km']) && is_numeric($row['distancia_percorrida_km'])) {
    return (int)round(((float)$row['distancia_percorrida_km']) * 1000);
  }

  return null;
}

/* ============================================================
   iTRACK HTTP
   ============================================================ */
function itrack_require_base_url() {
  global $ITRACK_BASE_URL;

  if (!$ITRACK_BASE_URL) {
    responder([
      'erro' => true,
      'msg' => 'ITRACK_BASE_URL não configurada. Configure a URL base fornecida pela Intertrack.',
    ], 500);
  }
}

function itrack_login_token() {
  global $ITRACK_BASE_URL, $ITRACK_TOKEN_FIXO, $ITRACK_EMPRESA, $ITRACK_USUARIO, $ITRACK_SENHA, $ITRACK_LOGIN_PATH;

  itrack_require_base_url();

  if ($ITRACK_TOKEN_FIXO !== '') {
    return $ITRACK_TOKEN_FIXO;
  }

  if (!empty($_SESSION['itrack_token']) && !empty($_SESSION['itrack_token_exp']) && time() < (int)$_SESSION['itrack_token_exp']) {
    return $_SESSION['itrack_token'];
  }

  if ($ITRACK_SENHA === '') {
    responder([
      'erro' => true,
      'msg' => 'ITRACK_SENHA ou ITRACK_TOKEN_FIXO não configurado. Sem isso não é possível autenticar na iTrack.',
    ], 500);
  }

  // Login POST conforme documentação: enviar apenas usuario + senha no JSON.
  // A empresa Cdouradogps já está na URL base: /cdouradogps.
  $payload = [
    'usuario' => $ITRACK_USUARIO,
    'senha'   => $ITRACK_SENHA,
  ];

  $url = rtrim($ITRACK_BASE_URL, '/') . '/' . ltrim($ITRACK_LOGIN_PATH, '/');

  $ch = curl_init();
  curl_setopt_array($ch, [
    CURLOPT_URL => $url,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_CUSTOMREQUEST => 'POST',
    CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
    CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
    CURLOPT_TIMEOUT => 30,
    CURLOPT_FOLLOWLOCATION => true,
  ]);

  $response = curl_exec($ch);
  $err = curl_error($ch);
  $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
  curl_close($ch);

  if ($err) {
    responder(['erro' => true, 'msg' => 'Erro no login iTrack: ' . $err], 502);
  }

  if ($code < 200 || $code >= 300) {
    responder([
      'erro' => true,
      'msg' => 'Login iTrack retornou HTTP ' . $code,
      'raw' => $response,
    ], 502);
  }

  $json = json_decode($response, true);

  if (!is_array($json)) {
    responder([
      'erro' => true,
      'msg' => 'Login iTrack não retornou JSON válido.',
      'raw' => $response,
    ], 502);
  }

  // Tenta formatos comuns de retorno do login.
  $token =
    $json['token'] ??
    $json['access_token'] ??
    $json['data']['token'] ??
    $json['data']['access_token'] ??
    $json['dados']['token'] ??
    $json['dados']['access_token'] ??
    $json['retorno']['token'] ??
    $json['retorno']['access_token'] ??
    null;

  if (!$token && isset($json['data'][0]) && is_array($json['data'][0])) {
    $token = $json['data'][0]['token'] ?? $json['data'][0]['access_token'] ?? null;
  }

  if (!$token) {
    responder([
      'erro' => true,
      'msg' => 'Token iTrack não encontrado no retorno do login. Ajuste itrack_login_token() conforme a documentação de Login.',
      'retorno_login' => $json,
    ], 502);
  }

  $_SESSION['itrack_token'] = $token;
  $_SESSION['itrack_token_exp'] = time() + (23 * 60 * 60);

  return $token;
}

function itrack_get_path($pathWithTokenPlaceholder) {
  global $ITRACK_BASE_URL;

  itrack_require_base_url();

  $token = itrack_login_token();

  $path = str_replace('{{token}}', rawurlencode($token), $pathWithTokenPlaceholder);
  $url = rtrim($ITRACK_BASE_URL, '/') . '/' . ltrim($path, '/');

  $ch = curl_init();
  curl_setopt_array($ch, [
    CURLOPT_URL => $url,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_CUSTOMREQUEST => 'GET',
    CURLOPT_TIMEOUT => 45,
    CURLOPT_FOLLOWLOCATION => true,
  ]);

  $response = curl_exec($ch);
  $err = curl_error($ch);
  $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
  curl_close($ch);

  if ($err) {
    responder(['erro' => true, 'msg' => 'Erro iTrack: ' . $err], 502);
  }

  if ($code < 200 || $code >= 300) {
    responder([
      'erro' => true,
      'msg' => 'iTrack retornou HTTP ' . $code,
      'raw' => $response,
    ], 502);
  }

  $json = json_decode($response, true);

  if (json_last_error() !== JSON_ERROR_NONE) {
    responder([
      'erro' => true,
      'msg' => 'Retorno iTrack não é JSON válido.',
      'raw' => $response,
    ], 502);
  }

  return $json;
}

function itrack_status_ok($json) {
  $msg = strtoupper((string)($json['mensagem'] ?? ''));
  return in_array($msg, ['SUCCESSFUL', 'SUCESSO'], true);
}

/* ============================================================
   iTRACK SALVAMENTO/CACHE
   ============================================================ */
function salvar_itrack_veiculos(PDO $pdo, array $veiculos) {
  $stmt = $pdo->prepare("
    INSERT INTO itrack_veiculos
    (
      id_veiculo, placa, descricao_veiculo, grupo_veiculo,
      id_cliente, nome_cliente, id_rastreador,
      latitude, longitude, localizacao,
      velocidade, data_hora_posicao,
      hodometro, ignicao, gps, nome_motorista,
      eventos_json, bruto_json
    )
    VALUES
    (
      :id_veiculo, :placa, :descricao_veiculo, :grupo_veiculo,
      :id_cliente, :nome_cliente, :id_rastreador,
      :latitude, :longitude, :localizacao,
      :velocidade, :data_hora_posicao,
      :hodometro, :ignicao, :gps, :nome_motorista,
      :eventos_json, :bruto_json
    )
    ON DUPLICATE KEY UPDATE
      id_veiculo = VALUES(id_veiculo),
      descricao_veiculo = VALUES(descricao_veiculo),
      grupo_veiculo = VALUES(grupo_veiculo),
      id_cliente = VALUES(id_cliente),
      nome_cliente = VALUES(nome_cliente),
      id_rastreador = VALUES(id_rastreador),
      latitude = VALUES(latitude),
      longitude = VALUES(longitude),
      localizacao = VALUES(localizacao),
      velocidade = VALUES(velocidade),
      data_hora_posicao = VALUES(data_hora_posicao),
      hodometro = VALUES(hodometro),
      ignicao = VALUES(ignicao),
      gps = VALUES(gps),
      nome_motorista = VALUES(nome_motorista),
      eventos_json = VALUES(eventos_json),
      bruto_json = VALUES(bruto_json),
      atualizado_em = CURRENT_TIMESTAMP
  ");

  $count = 0;

  foreach ($veiculos as $v) {
    $placa = placa_normalizada($v['placa'] ?? '');
    if (!$placa) continue;

    $stmt->execute([
      ':id_veiculo' => asIntOrNull($v['idVeiculo'] ?? null),
      ':placa' => $placa,
      ':descricao_veiculo' => asNull($v['descricaoVeiculo'] ?? null),
      ':grupo_veiculo' => asNull($v['grupoVeiculo'] ?? null),
      ':id_cliente' => asIntOrNull($v['idCliente'] ?? null),
      ':nome_cliente' => asNull($v['nomeCliente'] ?? null),
      ':id_rastreador' => asNull($v['idRastreador'] ?? null),
      ':latitude' => asFloatOrNull($v['latitude'] ?? null),
      ':longitude' => asFloatOrNull($v['longitude'] ?? null),
      ':localizacao' => asNull($v['localizacao'] ?? null),
      ':velocidade' => asFloatOrNull($v['velocidade'] ?? null),
      ':data_hora_posicao' => br_datetime_to_mysql($v['dataHoraPosicao'] ?? ''),
      ':hodometro' => asIntOrNull($v['hodometro'] ?? null),
      ':ignicao' => asIntOrNull($v['ignicao'] ?? null),
      ':gps' => asIntOrNull($v['gps'] ?? null),
      ':nome_motorista' => asNull($v['nomeMotorista'] ?? null),
      ':eventos_json' => json_or_null($v['eventos'] ?? null),
      ':bruto_json' => json_or_null($v),
    ]);

    $count++;
  }

  return $count;
}

function salvar_itrack_historico(PDO $pdo, string $placa, string $inicio14, string $fim14, array $json) {
  $inicioMysql = br_datetime_to_mysql($inicio14);
  $fimMysql = br_datetime_to_mysql($fim14);

  $item = $json['data'][0] ?? null;
  if (!is_array($item)) {
    return ['consulta_id' => null, 'posicoes' => 0];
  }

  $posicoes = is_array($item['posicoes'] ?? null) ? $item['posicoes'] : [];

  $stmt = $pdo->prepare("
    INSERT INTO itrack_historico_consultas
    (
      placa, data_inicio, data_fim,
      cliente_json, rastreador_json, veiculo_json,
      total_posicoes, bruto_json
    )
    VALUES
    (
      :placa, :data_inicio, :data_fim,
      :cliente_json, :rastreador_json, :veiculo_json,
      :total_posicoes, :bruto_json
    )
  ");

  $stmt->execute([
    ':placa' => $placa,
    ':data_inicio' => $inicioMysql,
    ':data_fim' => $fimMysql,
    ':cliente_json' => json_or_null($item['cliente'] ?? null),
    ':rastreador_json' => json_or_null($item['rastreador'] ?? null),
    ':veiculo_json' => json_or_null($item['veiculo'] ?? null),
    ':total_posicoes' => count($posicoes),
    ':bruto_json' => json_or_null($json),
  ]);

  $consultaId = (int)$pdo->lastInsertId();

  if (!$consultaId || !count($posicoes)) {
    return ['consulta_id' => $consultaId, 'posicoes' => 0];
  }

  $stmtPos = $pdo->prepare("
    INSERT INTO itrack_historico_posicoes
    (
      consulta_id, placa,
      latitude, longitude, localizacao,
      velocidade, data_hora_posicao, data_hora_servidor,
      hodometro, ignicao, gps,
      nome_motorista, cercas,
      temperatura_embarcada, temperatura_sensores,
      eventos_json, bruto_json
    )
    VALUES
    (
      :consulta_id, :placa,
      :latitude, :longitude, :localizacao,
      :velocidade, :data_hora_posicao, :data_hora_servidor,
      :hodometro, :ignicao, :gps,
      :nome_motorista, :cercas,
      :temperatura_embarcada, :temperatura_sensores,
      :eventos_json, :bruto_json
    )
  ");

  $inserted = 0;

  foreach ($posicoes as $p) {
    $lat = asFloatOrNull($p['latitude'] ?? null);
    $lng = asFloatOrNull($p['longitude'] ?? null);
    if ($lat === null || $lng === null) continue;

    $stmtPos->execute([
      ':consulta_id' => $consultaId,
      ':placa' => $placa,
      ':latitude' => $lat,
      ':longitude' => $lng,
      ':localizacao' => asNull($p['localizacao'] ?? null),
      ':velocidade' => asFloatOrNull($p['velocidade'] ?? null),
      ':data_hora_posicao' => br_datetime_to_mysql($p['dataHoraPosicao'] ?? ''),
      ':data_hora_servidor' => br_datetime_to_mysql($p['dataHoraServidor'] ?? ''),
      ':hodometro' => asIntOrNull($p['hodometro'] ?? null),
      ':ignicao' => asIntOrNull($p['ignicao'] ?? null),
      ':gps' => asIntOrNull($p['gps'] ?? null),
      ':nome_motorista' => asNull($p['nomeMotorista'] ?? null),
      ':cercas' => asNull($p['cercas'] ?? null),
      ':temperatura_embarcada' => asNull($p['temperaturaEmbarcada'] ?? null),
      ':temperatura_sensores' => asNull($p['temperaturaSensores'] ?? null),
      ':eventos_json' => json_or_null($p['eventos'] ?? null),
      ':bruto_json' => json_or_null($p),
    ]);

    $inserted++;
  }

  return ['consulta_id' => $consultaId, 'posicoes' => $inserted];
}

function salvar_itrack_distancia(PDO $pdo, string $placa, string $inicio14, string $fim14, array $json) {
  $inicioMysql = br_datetime_to_mysql($inicio14);
  $fimMysql = br_datetime_to_mysql($fim14);
  $data = is_array($json['data'] ?? null) ? $json['data'] : [];

  // Evita duplicidade: a iTrack pode ser consultada várias vezes para a mesma placa/período.
  // Antes o sistema fazia INSERT sempre, e o relatório somava registros repetidos.
  $stmtDel = $pdo->prepare("
    DELETE FROM itrack_distancia_hodometro
    WHERE placa = :placa
      AND data_inicio = :data_inicio
      AND data_fim = :data_fim
  ");

  $stmt = $pdo->prepare("
    INSERT INTO itrack_distancia_hodometro
    (
      placa, descricao_veiculo, cliente, id_rastreador,
      data_inicio, data_fim,
      distancia_percorrida_m, hodometro_inicial, hodometro_final,
      bruto_json
    )
    VALUES
    (
      :placa, :descricao_veiculo, :cliente, :id_rastreador,
      :data_inicio, :data_fim,
      :distancia_percorrida_m, :hodometro_inicial, :hodometro_final,
      :bruto_json
    )
  ");

  $count = 0;
  $lastId = null;

  foreach ($data as $d) {
    if (!is_array($d)) continue;

    $placaItem = placa_normalizada($d['placa'] ?? $placa) ?: $placa;

    $stmtDel->execute([
      ':placa' => $placaItem,
      ':data_inicio' => $inicioMysql,
      ':data_fim' => $fimMysql,
    ]);

    $stmt->execute([
      ':placa' => $placaItem,
      ':descricao_veiculo' => asNull($d['descricaoVeiculo'] ?? null),
      ':cliente' => asNull($d['cliente'] ?? null),
      ':id_rastreador' => asNull($d['idRastreador'] ?? null),
      ':data_inicio' => $inicioMysql,
      ':data_fim' => $fimMysql,
      ':distancia_percorrida_m' => asIntOrNull($d['distanciaPercorrida'] ?? null),
      ':hodometro_inicial' => asIntOrNull($d['hodometroInicial'] ?? null),
      ':hodometro_final' => asIntOrNull($d['hodometroFinal'] ?? null),
      ':bruto_json' => json_or_null($d),
    ]);

    $lastId = (int)$pdo->lastInsertId();
    $count++;
  }

  return ['id' => $lastId, 'registros' => $count];
}

/* ============================================================
   ROTAS iTRACK
   ============================================================ */
if ($_SERVER['REQUEST_METHOD'] === 'GET' && isset($_GET['itrack'])) {
  ensure_login();

  $acao = trim((string)$_GET['itrack']);
  $salvar = !empty($_GET['salvar']) && $_GET['salvar'] !== '0';

  try {
    /* ---------- Consulta API: listaveiculos ---------- */
    if ($acao === 'listaveiculos') {
      $json = itrack_get_path('/api/listaveiculos/{{token}}');
      $data = is_array($json['data'] ?? null) ? $json['data'] : [];

      $salvos = null;
      if ($salvar || isset($_GET['salvar'])) {
        $salvos = salvar_itrack_veiculos($pdo, $data);
      }

      responder([
        'sucesso' => true,
        'origem' => 'itrack',
        'tipo' => 'listaveiculos',
        'mensagem_itrack' => $json['mensagem'] ?? null,
        'total' => count($data),
        'salvos' => $salvos,
        'dados' => $json,
      ]);
    }

    /* ---------- Consulta API: historico ---------- */
    if ($acao === 'historico') {
      $placa = placa_normalizada($_GET['placa'] ?? '');
      $inicio = data_yyyymmddhhmmss($_GET['inicio'] ?? '');
      $fim = data_yyyymmddhhmmss($_GET['fim'] ?? '');

      if (!$placa || !$inicio || !$fim) {
        responder([
          'erro' => true,
          'msg' => 'Informe placa, inicio e fim. Use datas no formato yyyyMMddHHmmss.',
        ], 400);
      }

      $path = '/api/historico/detalhado/{{token}}/placa/'
        . rawurlencode($placa) . '/'
        . rawurlencode($inicio) . '/'
        . rawurlencode($fim);

      $json = itrack_get_path($path);

      $salvo = null;
      if ($salvar || isset($_GET['salvar'])) {
        $salvo = salvar_itrack_historico($pdo, $placa, $inicio, $fim, $json);
      }

      responder([
        'sucesso' => true,
        'origem' => 'itrack',
        'tipo' => 'historico',
        'placa' => $placa,
        'inicio' => $inicio,
        'fim' => $fim,
        'mensagem_itrack' => $json['mensagem'] ?? null,
        'salvo' => $salvo,
        'dados' => $json,
      ]);
    }

    /* ---------- Consulta API: distancia ---------- */
    if ($acao === 'distancia') {
      $placa = placa_normalizada($_GET['placa'] ?? '');
      $inicio = data_yyyymmddhhmmss($_GET['inicio'] ?? '');
      $fim = data_yyyymmddhhmmss($_GET['fim'] ?? '');

      if (!$placa || !$inicio || !$fim) {
        responder([
          'erro' => true,
          'msg' => 'Informe placa, inicio e fim. Use datas no formato yyyyMMddHHmmss.',
        ], 400);
      }

      $path = '/api/relatorios/distanciapercorrida/hodometro/{{token}}/placa/'
        . rawurlencode($placa) . '/'
        . rawurlencode($inicio) . '/'
        . rawurlencode($fim);

      $json = itrack_get_path($path);

      $salvo = null;
      if ($salvar || isset($_GET['salvar'])) {
        $salvo = salvar_itrack_distancia($pdo, $placa, $inicio, $fim, $json);
      }

      responder([
        'sucesso' => true,
        'origem' => 'itrack',
        'tipo' => 'distancia',
        'placa' => $placa,
        'inicio' => $inicio,
        'fim' => $fim,
        'mensagem_itrack' => $json['mensagem'] ?? null,
        'salvo' => $salvo,
        'dados' => $json,
      ]);
    }

    /* ---------- Cache local: veiculos ---------- */
    if ($acao === 'veiculos_cache') {
      $stmt = $pdo->query("SELECT * FROM itrack_veiculos ORDER BY placa ASC");
      $rows = $stmt->fetchAll();

      responder([
        'sucesso' => true,
        'origem' => 'cache',
        'tipo' => 'veiculos_cache',
        'total' => count($rows),
        'dados' => $rows,
      ]);
    }

    /* ---------- Cache local: historico ---------- */
    if ($acao === 'historico_cache') {
      $placa = placa_normalizada($_GET['placa'] ?? '');
      if (!$placa) responder(['erro' => true, 'msg' => 'Informe uma placa válida.'], 400);

      $stmt = $pdo->prepare("
        SELECT *
        FROM itrack_historico_consultas
        WHERE placa = :placa
        ORDER BY id DESC
        LIMIT 20
      ");
      $stmt->execute([':placa' => $placa]);
      $consultas = $stmt->fetchAll();

      responder([
        'sucesso' => true,
        'origem' => 'cache',
        'tipo' => 'historico_cache',
        'placa' => $placa,
        'total' => count($consultas),
        'dados' => $consultas,
      ]);
    }

    /* ---------- Cache local: posições de uma consulta ---------- */
    if ($acao === 'posicoes_cache') {
      $consultaId = asIntOrNull($_GET['consulta_id'] ?? null);
      if (!$consultaId) responder(['erro' => true, 'msg' => 'Informe consulta_id.'], 400);

      $stmt = $pdo->prepare("
        SELECT *
        FROM itrack_historico_posicoes
        WHERE consulta_id = :consulta_id
        ORDER BY data_hora_posicao ASC, id ASC
      ");
      $stmt->execute([':consulta_id' => $consultaId]);
      $rows = $stmt->fetchAll();

      responder([
        'sucesso' => true,
        'origem' => 'cache',
        'tipo' => 'posicoes_cache',
        'consulta_id' => $consultaId,
        'total' => count($rows),
        'dados' => $rows,
      ]);
    }

    /* ---------- Cache local: distancia ---------- */
    if ($acao === 'distancia_cache') {
      $placa = placa_normalizada($_GET['placa'] ?? '');

      $where = [];
      $params = [];

      if ($placa) {
        $where[] = 'placa = :placa';
        $params[':placa'] = $placa;
      }

      $sql = "SELECT * FROM itrack_distancia_hodometro";
      if ($where) $sql .= " WHERE " . implode(" AND ", $where);
      $sql .= " ORDER BY id DESC LIMIT 50";

      $stmt = $pdo->prepare($sql);
      $stmt->execute($params);
      $rows = $stmt->fetchAll();

      responder([
        'sucesso' => true,
        'origem' => 'cache',
        'tipo' => 'distancia_cache',
        'placa' => $placa,
        'total' => count($rows),
        'dados' => $rows,
      ]);
    }


    /* ---------- Nova tela: Motoristas ----------
       Retorna velocidade média, máxima e KM rodado estimado por motorista.
       Usa o cache salvo em itrack_historico_posicoes.

       Observação:
       - A distância/hodômetro oficial da iTrack é por placa/veículo.
       - Para motorista individual, o KM abaixo é estimado por GPS, somando
         os trechos entre posições consecutivas do mesmo motorista + mesma placa.

       Parâmetros:
       - periodo=1d|7d|30d ou inicio/fim em yyyyMMddHHmmss
       - placa opcional
       - atualizar=1 opcional: consulta histórico iTrack antes de retornar.
    */
    if ($acao === 'motoristas') {
      [$inicio14, $fim14, $inicioMysql, $fimMysql] = periodo_para_range14(
        $_GET['periodo'] ?? '1d',
        $_GET['inicio'] ?? null,
        $_GET['fim'] ?? null
      );

      $placa = placa_normalizada($_GET['placa'] ?? '');
      $atualizar = !empty($_GET['atualizar']) && $_GET['atualizar'] !== '0';
      $salvos = [];

      if ($atualizar) {
        $placasParaAtualizar = [];

        if ($placa) {
          $placasParaAtualizar[] = $placa;
        } else {
          $stmtPlacas = $pdo->query("SELECT DISTINCT placa FROM itrack_veiculos WHERE placa IS NOT NULL AND placa <> '' ORDER BY placa ASC");
          $placasParaAtualizar = array_values(array_filter(array_map(fn($r) => placa_normalizada($r['placa'] ?? ''), $stmtPlacas->fetchAll())));
        }

        foreach ($placasParaAtualizar as $pAtual) {
          try {
            $pathHist = '/api/historico/detalhado/{{token}}/placa/'
              . rawurlencode($pAtual) . '/'
              . rawurlencode($inicio14) . '/'
              . rawurlencode($fim14);

            $jsonHist = itrack_get_path($pathHist);
            $salvos[$pAtual] = salvar_itrack_historico($pdo, $pAtual, $inicio14, $fim14, $jsonHist);
          } catch (Exception $eAtual) {
            $salvos[$pAtual] = ['erro' => true, 'msg' => (function_exists('paiErroTexto') ? paiErroTexto($eAtual) : $eAtual->getMessage())];
          }
        }
      }

      $where = [
        'data_hora_posicao IS NOT NULL',
        'data_hora_posicao BETWEEN :inicio AND :fim',
        'velocidade IS NOT NULL'
      ];
      $params = [
        ':inicio' => $inicioMysql,
        ':fim' => $fimMysql,
      ];

      if ($placa) {
        $where[] = 'placa = :placa';
        $params[':placa'] = $placa;
      }

      $sql = "
        SELECT
          COALESCE(NULLIF(TRIM(nome_motorista), ''), 'Não informado') AS motorista,
          COUNT(*) AS total_posicoes,
          COUNT(DISTINCT placa) AS total_veiculos,
          GROUP_CONCAT(DISTINCT placa ORDER BY placa SEPARATOR ',') AS placas,
          ROUND(AVG(CASE WHEN velocidade >= 0 AND velocidade <= 200 THEN velocidade END), 2) AS velocidade_media,
          ROUND(MAX(CASE WHEN velocidade >= 0 AND velocidade <= 200 THEN velocidade END), 2) AS velocidade_maxima,
          MIN(data_hora_posicao) AS primeira_posicao,
          MAX(data_hora_posicao) AS ultima_posicao
        FROM itrack_historico_posicoes
        WHERE " . implode(' AND ', $where) . "
        GROUP BY COALESCE(NULLIF(TRIM(nome_motorista), ''), 'Não informado')
        ORDER BY velocidade_maxima DESC, motorista ASC
      ";

      $stmt = $pdo->prepare($sql);
      $stmt->execute($params);
      $rows = $stmt->fetchAll();

      /* ------------------------------------------------------------
         KM rodado por motorista
         ------------------------------------------------------------
         A tabela itrack_distancia_hodometro salva distância oficial por placa,
         mas não possui nome_motorista. Para a aba de Motoristas, calculamos
         uma distância estimada pelas posições GPS históricas, agrupando por:
         nome_motorista + placa.

         O frontend já aceita qualquer um destes campos:
         total_km, km_total, distancia_km, distancia_percorrida_km.
      */
      $wherePts = [
        'data_hora_posicao IS NOT NULL',
        'data_hora_posicao BETWEEN :inicio AND :fim',
        'latitude IS NOT NULL',
        'longitude IS NOT NULL'
      ];

      $paramsPts = [
        ':inicio' => $inicioMysql,
        ':fim' => $fimMysql,
      ];

      if ($placa) {
        $wherePts[] = 'placa = :placa';
        $paramsPts[':placa'] = $placa;
      }

      $sqlPts = "
        SELECT
          COALESCE(NULLIF(TRIM(nome_motorista), ''), 'Não informado') AS motorista,
          placa,
          latitude,
          longitude,
          data_hora_posicao
        FROM itrack_historico_posicoes
        WHERE " . implode(' AND ', $wherePts) . "
        ORDER BY motorista ASC, placa ASC, data_hora_posicao ASC, id ASC
      ";

      $stmtPts = $pdo->prepare($sqlPts);
      $stmtPts->execute($paramsPts);
      $ptsRows = $stmtPts->fetchAll();

      $kmPorMotorista = [];
      $ultimoPorMotoristaPlaca = [];

      foreach ($ptsRows as $ponto) {
        $motoristaNome = trim((string)($ponto['motorista'] ?? ''));
        if ($motoristaNome === '') $motoristaNome = 'Não informado';

        $placaPt = placa_normalizada($ponto['placa'] ?? '');
        if (!$placaPt) continue;

        $lat = asFloatOrNull($ponto['latitude'] ?? null);
        $lng = asFloatOrNull($ponto['longitude'] ?? null);
        if ($lat === null || $lng === null) continue;

        if (!isset($kmPorMotorista[$motoristaNome])) {
          $kmPorMotorista[$motoristaNome] = 0.0;
        }

        $chave = $motoristaNome . '|' . $placaPt;
        $tsAtual = strtotime((string)($ponto['data_hora_posicao'] ?? ''));

        if (isset($ultimoPorMotoristaPlaca[$chave])) {
          $anterior = $ultimoPorMotoristaPlaca[$chave];

          $segKm = hav_km(
            $anterior['lat'],
            $anterior['lng'],
            $lat,
            $lng
          );

          $usarTrecho = is_finite($segKm) && $segKm >= 0;

          // Filtro anti-salto de GPS:
          // 1) se houver intervalo de tempo, descarta trecho com velocidade impossível;
          // 2) se não houver intervalo confiável, descarta apenas saltos muito grandes.
          if ($usarTrecho) {
            $tsAnterior = $anterior['ts'] ?? null;

            if ($tsAnterior && $tsAtual && $tsAtual > $tsAnterior) {
              $horas = max(1, $tsAtual - $tsAnterior) / 3600;
              $velTrecho = $segKm / $horas;

              if ($velTrecho > 200) {
                $usarTrecho = false;
              }
            } elseif ($segKm > 50) {
              $usarTrecho = false;
            }
          }

          if ($usarTrecho) {
            $kmPorMotorista[$motoristaNome] += $segKm;
          }
        }

        $ultimoPorMotoristaPlaca[$chave] = [
          'lat' => $lat,
          'lng' => $lng,
          'ts' => $tsAtual ?: null,
        ];
      }

      $totalKmMotoristas = 0.0;

      foreach ($rows as &$r) {
        $motoristaNome = trim((string)($r['motorista'] ?? ''));
        if ($motoristaNome === '') $motoristaNome = 'Não informado';

        $km = round((float)($kmPorMotorista[$motoristaNome] ?? 0), 3);
        $metros = (int)round($km * 1000);

        // Mantém vários nomes para compatibilidade com o frontend atual.
        $r['total_km'] = $km;
        $r['km_total'] = $km;
        $r['distancia_km'] = $km;
        $r['distancia_percorrida_km'] = $km;
        $r['distancia_percorrida_m'] = $metros;
        $r['fonte_distancia'] = 'posicoes_estimado';

        $totalKmMotoristas += $km;
      }
      unset($r);

      responder([
        'sucesso' => true,
        'origem' => $atualizar ? 'itrack_cache' : 'cache',
        'tipo' => 'motoristas',
        'inicio' => $inicio14,
        'fim' => $fim14,
        'inicio_mysql' => $inicioMysql,
        'fim_mysql' => $fimMysql,
        'placa' => $placa,
        'atualizado' => $atualizar,
        'salvos' => $salvos,
        'total' => count($rows),
        'total_km' => round($totalKmMotoristas, 3),
        'fonte_distancia' => 'posicoes_estimado',
        'dados' => $rows,
      ]);
    }


    /* ---------- Nova tela: Histórico Veicular ----------
       Retorna distância percorrida por veículo em 1 dia, 7 dias, 30 dias
       ou período específico. Usa cache de distância/hodômetro e, se não
       houver distância em cache, calcula uma estimativa pelas posições.

       Parâmetros:
       - periodo=1d|7d|30d ou inicio/fim em yyyyMMddHHmmss
       - placa opcional
       - atualizar=1 opcional: consulta distância iTrack antes de retornar.
    */
    if ($acao === 'historico_veicular') {
      [$inicio14, $fim14, $inicioMysql, $fimMysql] = periodo_para_range14(
        $_GET['periodo'] ?? '1d',
        $_GET['inicio'] ?? null,
        $_GET['fim'] ?? null
      );

      $placa = placa_normalizada($_GET['placa'] ?? '');
      $atualizar = !empty($_GET['atualizar']) && $_GET['atualizar'] !== '0';
      $salvos = [];

      if ($atualizar) {
        $placasParaAtualizar = [];

        if ($placa) {
          $placasParaAtualizar[] = $placa;
        } else {
          $stmtPlacas = $pdo->query("SELECT DISTINCT placa FROM itrack_veiculos WHERE placa IS NOT NULL AND placa <> '' ORDER BY placa ASC");
          $placasParaAtualizar = array_values(array_filter(array_map(fn($r) => placa_normalizada($r['placa'] ?? ''), $stmtPlacas->fetchAll())));
        }

        foreach ($placasParaAtualizar as $pAtual) {
          try {
            $path = '/api/relatorios/distanciapercorrida/hodometro/{{token}}/placa/'
              . rawurlencode($pAtual) . '/'
              . rawurlencode($inicio14) . '/'
              . rawurlencode($fim14);

            $jsonDist = itrack_get_path($path);
            $salvoDist = salvar_itrack_distancia($pdo, $pAtual, $inicio14, $fim14, $jsonDist);

            // Também salva posições históricas. Distância/hodômetro não traz motorista nem estatísticas confiáveis de velocidade.
            $pathHist = '/api/historico/detalhado/{{token}}/placa/'
              . rawurlencode($pAtual) . '/'
              . rawurlencode($inicio14) . '/'
              . rawurlencode($fim14);

            $jsonHist = itrack_get_path($pathHist);
            $salvoHist = salvar_itrack_historico($pdo, $pAtual, $inicio14, $fim14, $jsonHist);

            $salvos[$pAtual] = [
              'distancia' => $salvoDist,
              'historico' => $salvoHist,
            ];
          } catch (Exception $eAtual) {
            $salvos[$pAtual] = ['erro' => true, 'msg' => (function_exists('paiErroTexto') ? paiErroTexto($eAtual) : $eAtual->getMessage())];
          }
        }
      }

      $where = ['data_inicio >= :inicio', 'data_fim <= :fim'];
      $params = [':inicio' => $inicioMysql, ':fim' => $fimMysql];

      if ($placa) {
        $where[] = 'placa = :placa';
        $params[':placa'] = $placa;
      }

      $sqlDist = "
        SELECT
          placa,
          MAX(descricao_veiculo) AS descricao_veiculo,
          MAX(cliente) AS cliente,
          MAX(id_rastreador) AS id_rastreador,
          SUM(COALESCE(distancia_percorrida_m, 0)) AS distancia_percorrida_m,
          ROUND(SUM(COALESCE(distancia_percorrida_m, 0)) / 1000, 3) AS distancia_percorrida_km,
          MIN(hodometro_inicial) AS hodometro_inicial,
          MAX(hodometro_final) AS hodometro_final,
          MIN(data_inicio) AS data_inicio,
          MAX(data_fim) AS data_fim,
          COUNT(*) AS total_registros,
          'distancia_hodometro' AS fonte_distancia
        FROM itrack_distancia_hodometro
        WHERE " . implode(' AND ', $where) . "
        GROUP BY placa
      ";

      $stmt = $pdo->prepare($sqlDist);
      $stmt->execute($params);
      $distRows = $stmt->fetchAll();

      $porPlaca = [];
      foreach ($distRows as $r) {
        $p = placa_normalizada($r['placa'] ?? '');
        if (!$p) continue;
        $porPlaca[$p] = $r;
      }

      // Complemento: veículos com posições no período, mesmo que ainda não tenham distância/hodômetro salvo.
      $wherePos = ['p.data_hora_posicao BETWEEN :inicio AND :fim'];
      $paramsPos = [':inicio' => $inicioMysql, ':fim' => $fimMysql];
      if ($placa) {
        $wherePos[] = 'p.placa = :placa';
        $paramsPos[':placa'] = $placa;
      }

      $sqlPosPlacas = "
        SELECT
          p.placa,
          COUNT(*) AS total_posicoes,
          MIN(p.data_hora_posicao) AS primeira_posicao,
          MAX(p.data_hora_posicao) AS ultima_posicao,
          MAX(v.descricao_veiculo) AS descricao_veiculo,
          MAX(v.nome_cliente) AS cliente,
          MAX(v.id_rastreador) AS id_rastreador,
          MIN(p.hodometro) AS hodometro_inicial,
          MAX(p.hodometro) AS hodometro_final,
          ROUND(AVG(CASE WHEN p.velocidade >= 0 AND p.velocidade <= 200 THEN p.velocidade END), 2) AS velocidade_media,
          ROUND(MAX(CASE WHEN p.velocidade >= 0 AND p.velocidade <= 200 THEN p.velocidade END), 2) AS velocidade_maxima
        FROM itrack_historico_posicoes p
        LEFT JOIN itrack_veiculos v ON v.placa = p.placa
        WHERE " . implode(' AND ', $wherePos) . "
        GROUP BY p.placa
      ";

      $stmtPosPlacas = $pdo->prepare($sqlPosPlacas);
      $stmtPosPlacas->execute($paramsPos);
      $posPlacas = $stmtPosPlacas->fetchAll();

      foreach ($posPlacas as $vp) {
        $p = placa_normalizada($vp['placa'] ?? '');
        if (!$p) continue;

        if (isset($porPlaca[$p])) {
          // Complementa registros oficiais de distância com velocidade/motorista vindos das posições.
          $porPlaca[$p]['total_posicoes'] = $vp['total_posicoes'] ?? 0;
          $porPlaca[$p]['velocidade_media'] = $vp['velocidade_media'] ?? null;
          $porPlaca[$p]['velocidade_maxima'] = $vp['velocidade_maxima'] ?? null;
          if (empty($porPlaca[$p]['descricao_veiculo'])) $porPlaca[$p]['descricao_veiculo'] = $vp['descricao_veiculo'] ?? null;
          if (empty($porPlaca[$p]['cliente'])) $porPlaca[$p]['cliente'] = $vp['cliente'] ?? null;
          if (empty($porPlaca[$p]['id_rastreador'])) $porPlaca[$p]['id_rastreador'] = $vp['id_rastreador'] ?? null;
          continue;
        }

        $stmtPts = $pdo->prepare(" 
          SELECT latitude, longitude
          FROM itrack_historico_posicoes
          WHERE placa = :placa
            AND data_hora_posicao BETWEEN :inicio AND :fim
            AND latitude IS NOT NULL
            AND longitude IS NOT NULL
          ORDER BY data_hora_posicao ASC, id ASC
        ");
        $stmtPts->execute([':placa' => $p, ':inicio' => $inicioMysql, ':fim' => $fimMysql]);
        $pts = $stmtPts->fetchAll();
        $kmEstimado = distancia_km_from_posicoes($pts);

        $porPlaca[$p] = [
          'placa' => $p,
          'descricao_veiculo' => $vp['descricao_veiculo'] ?? null,
          'cliente' => $vp['cliente'] ?? null,
          'id_rastreador' => $vp['id_rastreador'] ?? null,
          'distancia_percorrida_m' => round($kmEstimado * 1000),
          'distancia_percorrida_km' => round($kmEstimado, 3),
          'hodometro_inicial' => $vp['hodometro_inicial'] ?? null,
          'hodometro_final' => $vp['hodometro_final'] ?? null,
          'data_inicio' => $vp['primeira_posicao'] ?? $inicioMysql,
          'data_fim' => $vp['ultima_posicao'] ?? $fimMysql,
          'total_registros' => 0,
          'total_posicoes' => $vp['total_posicoes'] ?? 0,
          'velocidade_media' => $vp['velocidade_media'] ?? null,
          'velocidade_maxima' => $vp['velocidade_maxima'] ?? null,
          'fonte_distancia' => 'posicoes_estimado',
        ];
      }

      $dados = array_values($porPlaca);
      usort($dados, fn($a, $b) => ((float)($b['distancia_percorrida_km'] ?? 0)) <=> ((float)($a['distancia_percorrida_km'] ?? 0)));

      $totalKm = 0.0;
      foreach ($dados as $d) $totalKm += (float)($d['distancia_percorrida_km'] ?? 0);

      responder([
        'sucesso' => true,
        'origem' => $atualizar ? 'itrack_cache' : 'cache',
        'tipo' => 'historico_veicular',
        'inicio' => $inicio14,
        'fim' => $fim14,
        'inicio_mysql' => $inicioMysql,
        'fim_mysql' => $fimMysql,
        'placa' => $placa,
        'atualizado' => $atualizar,
        'salvos' => $salvos,
        'total' => count($dados),
        'total_km' => round($totalKm, 3),
        'dados' => $dados,
      ]);
    }

    responder(['erro' => true, 'msg' => 'Ação iTrack inválida.'], 400);

  } catch (Exception $e) {
    responder([
      'erro' => true,
      'msg' => 'Falha na ação iTrack: ' . (function_exists('paiErroTexto') ? paiErroTexto($e) : $e->getMessage()),
    ], 500);
  }
}

/* ============================================================
   GET LOCAL: LISTAR TELEMETRIA FUNERÁRIA
   ============================================================ */
if ($_SERVER['REQUEST_METHOD'] === 'GET' && isset($_GET['listar'])) {
  // 23/10/2026 (segurança): a lista de telemetria (rotas e GPS) exige login do app. Modo: 'pai_protecao_modo_telemetria'.
  if (function_exists('paiProtecao')) {
    paiProtecao('login', [], 'telemetria:listar', 'telemetria');
  }
  try {
    $where = [];
    $params = [];

    if (!empty($_GET['sepultamento_id'])) {
      $where[] = 'sepultamento_id = :sid';
      $params[':sid'] = (int)$_GET['sepultamento_id'];
    }

    if (!empty($_GET['tipo'])) {
      $where[] = 'tipo = :tipo';
      $params[':tipo'] = $_GET['tipo'];
    }

    if (!empty($_GET['placa'])) {
      $placa = placa_normalizada($_GET['placa']);
      if ($placa) {
        $where[] = 'placa = :placa';
        $params[':placa'] = $placa;
      }
    }

    $sql = "SELECT * FROM telemetria";
    if ($where) $sql .= " WHERE " . implode(" AND ", $where);
    $sql .= " ORDER BY id DESC";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();

    responder([
      'sucesso' => true,
      'total' => count($rows),
      'dados' => $rows,
    ]);
  } catch (Exception $e) {
    responder([
      'erro' => true,
      'msg' => 'Erro ao listar: ' . (function_exists('paiErroTexto') ? paiErroTexto($e) : $e->getMessage()),
    ], 500);
  }
}

/* ============================================================
   POST LOCAL: INSERIR / SEED / VINCULAR
   ============================================================ */
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
  ensure_login();

  $inputRaw = file_get_contents('php://input');
  $json = json_decode($inputRaw, true);

  if (!$json || !is_array($json)) {
    responder(['erro' => true, 'msg' => 'JSON inválido.'], 400);
  }

  $acao = $json['acao'] ?? '';

  /* ---------- SEED ---------- */
  if ($acao === 'seed') {
    try {
      $user = titlecase($_SESSION['usuario_nome']);
      $now = date('Y-m-d H:i:s');

      $stmt = $pdo->prepare("
        INSERT INTO telemetria
        (
          sepultamento_id, tipo, agente, falecido,
          veiculo_nome, placa, veiculo_obs,
          inicio_ts, inicio_lat, inicio_lng,
          fim_ts, fim_lat, fim_lng,
          distancia_km, duracao_seg, vel_media_kmh, vel_max_kmh,
          amostras, pontos_json, source_device, origem_dados, encerrado
        )
        VALUES
        (
          :sid1, 'para_velorio', :ag1, 'João de Souza',
          'Fiorino 03', 'ABC-1234', 'Tanque meio',
          :i1, -12.15, -45.25,
          :f1, -12.20, -45.30,
          12.350, 3600, 12.35, 68.7,
          45, '[]', 'web', 'web', 1
        ),
        (
          :sid2, 'para_sepultamento', :ag1, 'Maria das Dores',
          'Ducato 01', 'DEF-5678', 'Com coroa',
          :i2, -12.10, -45.20,
          :f2, -12.08, -45.18,
          6.420, 2400, 9.63, 54.1,
          30, '[]', 'web', 'web', 1
        ),
        (
          :sid3, 'remocao', :ag1, 'José Pereira',
          'Fiorino 02', 'GHI-9012', 'Prancha',
          :i3, -12.05, -45.10,
          :f3, -12.00, -45.12,
          9.000, 3000, 10.80, 72.0,
          36, '[]', 'web', 'web', 1
        )
      ");

      $stmt->execute([
        ':sid1' => 101,
        ':sid2' => 102,
        ':sid3' => 103,
        ':ag1' => $user,
        ':i1' => date('Y-m-d H:i:s', time() - 3600),
        ':f1' => $now,
        ':i2' => date('Y-m-d H:i:s', time() - 2400),
        ':f2' => $now,
        ':i3' => date('Y-m-d H:i:s', time() - 3000),
        ':f3' => $now,
      ]);

      responder(['sucesso' => true, 'msg' => 'Seed inserido.']);
    } catch (Exception $e) {
      responder(['erro' => true, 'msg' => 'Seed falhou: ' . (function_exists('paiErroTexto') ? paiErroTexto($e) : $e->getMessage())], 500);
    }
  }

  /* ---------- INSERIR TELEMETRIA FUNERÁRIA ---------- */
  if ($acao === 'inserir') {
    try {
      $agente = titlecase($_SESSION['usuario_nome']);

      $pts_raw = $json['pontos_json'] ?? null;
      $pts = normalize_pts($pts_raw);

      $dist = asFloatOrNull($json['distancia_km'] ?? null);
      $dur  = asIntOrNull($json['duracao_seg'] ?? ($json['duracao_s'] ?? null));
      $velm = asFloatOrNull($json['vel_media_kmh'] ?? ($json['velocidade_media'] ?? null));
      $velx = asFloatOrNull($json['vel_max_kmh'] ?? ($json['velocidade_max'] ?? null));
      $amostras = asIntOrNull($json['amostras'] ?? null);

      if (count($pts) >= 2) {
        [$dist, $dur, $velm, $velx] = stats_from_points($pts);

        $dist = $dist !== null ? round($dist, 3) : null;
        $dur  = $dur !== null ? (int)$dur : null;
        $velm = $velm !== null ? round($velm, 2) : null;
        $velx = $velx !== null ? round($velx, 2) : null;
        $amostras = count($pts);

        if (empty($json['inicio_lat'])) $json['inicio_lat'] = $pts[0]['lat'];
        if (empty($json['inicio_lng'])) $json['inicio_lng'] = $pts[0]['lng'];
        if (empty($json['fim_lat']))    $json['fim_lat']    = $pts[$amostras - 1]['lat'];
        if (empty($json['fim_lng']))    $json['fim_lng']    = $pts[$amostras - 1]['lng'];

        if (empty($json['inicio_ts']) && ($pts[0]['t'] ?? null)) {
          $json['inicio_ts'] = date('Y-m-d H:i:s', (int)$pts[0]['t']);
        }

        if (empty($json['fim_ts']) && ($pts[$amostras - 1]['t'] ?? null)) {
          $json['fim_ts'] = date('Y-m-d H:i:s', (int)$pts[$amostras - 1]['t']);
        }
      }

      $pontos_json_to_store = $pts
        ? json_encode($pts, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
        : null;

      $placa = !empty($json['placa']) ? placa_normalizada($json['placa']) : null;

      $stmt = $pdo->prepare("
        INSERT INTO telemetria
        (
          sepultamento_id, tipo, agente, falecido,
          veiculo_nome, placa, id_veiculo_itrack, id_rastreador_itrack,
          nome_motorista, veiculo_obs,
          inicio_ts, inicio_lat, inicio_lng,
          fim_ts, fim_lat, fim_lng,
          distancia_km, duracao_seg, vel_media_kmh, vel_max_kmh,
          hodometro_inicial, hodometro_final, distancia_hodometro_m,
          amostras, pontos_json, source_device, origem_dados, encerrado
        )
        VALUES
        (
          :sepultamento_id, :tipo, :agente, :falecido,
          :veiculo_nome, :placa, :id_veiculo_itrack, :id_rastreador_itrack,
          :nome_motorista, :veiculo_obs,
          :inicio_ts, :inicio_lat, :inicio_lng,
          :fim_ts, :fim_lat, :fim_lng,
          :distancia_km, :duracao_seg, :vel_media_kmh, :vel_max_kmh,
          :hodometro_inicial, :hodometro_final, :distancia_hodometro_m,
          :amostras, :pontos_json, :source_device, :origem_dados, :encerrado
        )
      ");

      $stmt->execute([
        ':sepultamento_id' => (int)($json['sepultamento_id'] ?? 0),
        ':tipo' => $json['tipo'] ?? 'para_velorio',
        ':agente' => $agente,
        ':falecido' => asNull($json['falecido'] ?? null),

        ':veiculo_nome' => asNull($json['veiculo_nome'] ?? null),
        ':placa' => $placa,
        ':id_veiculo_itrack' => asIntOrNull($json['id_veiculo_itrack'] ?? null),
        ':id_rastreador_itrack' => asNull($json['id_rastreador_itrack'] ?? null),
        ':nome_motorista' => asNull($json['nome_motorista'] ?? null),
        ':veiculo_obs' => asNull($json['veiculo_obs'] ?? null),

        ':inicio_ts' => asNull($json['inicio_ts'] ?? date('Y-m-d H:i:s')),
        ':inicio_lat' => asFloatOrNull($json['inicio_lat'] ?? null),
        ':inicio_lng' => asFloatOrNull($json['inicio_lng'] ?? null),

        ':fim_ts' => asNull($json['fim_ts'] ?? null),
        ':fim_lat' => asFloatOrNull($json['fim_lat'] ?? null),
        ':fim_lng' => asFloatOrNull($json['fim_lng'] ?? null),

        ':distancia_km' => $dist,
        ':duracao_seg' => $dur,
        ':vel_media_kmh' => $velm,
        ':vel_max_kmh' => $velx,

        ':hodometro_inicial' => asIntOrNull($json['hodometro_inicial'] ?? null),
        ':hodometro_final' => asIntOrNull($json['hodometro_final'] ?? null),
        ':distancia_hodometro_m' => asIntOrNull($json['distancia_hodometro_m'] ?? null),

        ':amostras' => $amostras,
        ':pontos_json' => $pontos_json_to_store,
        ':source_device' => asNull($json['source_device'] ?? 'web'),
        ':origem_dados' => asNull($json['origem_dados'] ?? 'web'),
        ':encerrado' => !empty($json['encerrado']) ? 1 : 0,
      ]);

      $id = (int)$pdo->lastInsertId();

      responder([
        'sucesso' => true,
        'id' => $id,
      ]);
    } catch (Exception $e) {
      responder(['erro' => true, 'msg' => 'Erro ao inserir: ' . (function_exists('paiErroTexto') ? paiErroTexto($e) : $e->getMessage())], 500);
    }
  }


  /* ---------- INSERIR TELEMETRIA FUNERÁRIA USANDO ROTA DO RASTREADOR iTRACK ----------
     Recebe placa + início/fim e grava a rota real consultando a iTrack.

     IMPORTANTE:
     - Se houver placa e a iTrack retornar pontos suficientes, grava com rota.
     - Se houver placa, mas a iTrack retornar 0 ou 1 ponto, grava mesmo assim sem rota
       para o atendimento aparecer no painel.
     - Se não houver placa, grava sem rota como "manual_sem_rota". Isso atende o caso
       de OUTRA EMPRESA / veículo sem rastreador.
  */
  if ($acao === 'inserir_itrack') {
    try {
      $agente = titlecase($_SESSION['usuario_nome']);

      $placa = placa_normalizada($json['placa'] ?? '');
      $inicioMysql = input_datetime_to_mysql($json['inicio_ts'] ?? ($json['inicio_iso'] ?? null));
      $fimMysql = input_datetime_to_mysql($json['fim_ts'] ?? ($json['fim_iso'] ?? null));

      if (!$inicioMysql) $inicioMysql = date('Y-m-d H:i:s');
      if (!$fimMysql) $fimMysql = date('Y-m-d H:i:s');

      if (strtotime($fimMysql) <= strtotime($inicioMysql)) {
        // Evita erro quando o encerramento acontece no mesmo segundo do início.
        $fimMysql = date('Y-m-d H:i:s', strtotime($inicioMysql) + 60);
      }

      $tipoTelemetria = $json['tipo'] ?? 'para_velorio';
      $sepultamentoId = (int)($json['sepultamento_id'] ?? 0);
      $falecido = asNull($json['falecido'] ?? null);
      $veiculoObsBase = asNull($json['veiculo_obs'] ?? null);

      /* ------------------------------------------------------------
         Caso SEM PLACA: OUTRA EMPRESA / sem rastreador.
         Não tenta iTrack, mas grava a telemetria para aparecer no ?listar=1.
      ------------------------------------------------------------ */
      if (!$placa) {
        $veiculoNomeManual = asNull($json['veiculo_nome'] ?? null) ?: 'OUTRA EMPRESA';
        $obsSemPlaca = trim(($veiculoObsBase ? $veiculoObsBase . ' | ' : '') . 'Sem placa/rastreador: rota não consultada na iTrack.');

        $stmt = $pdo->prepare("
          INSERT INTO telemetria
          (
            sepultamento_id, tipo, agente, falecido,
            veiculo_nome, placa, id_veiculo_itrack, id_rastreador_itrack,
            nome_motorista, veiculo_obs,
            inicio_ts, inicio_lat, inicio_lng,
            fim_ts, fim_lat, fim_lng,
            distancia_km, duracao_seg, vel_media_kmh, vel_max_kmh,
            hodometro_inicial, hodometro_final, distancia_hodometro_m,
            amostras, pontos_json, source_device, origem_dados, encerrado
          )
          VALUES
          (
            :sepultamento_id, :tipo, :agente, :falecido,
            :veiculo_nome, :placa, :id_veiculo_itrack, :id_rastreador_itrack,
            :nome_motorista, :veiculo_obs,
            :inicio_ts, :inicio_lat, :inicio_lng,
            :fim_ts, :fim_lat, :fim_lng,
            :distancia_km, :duracao_seg, :vel_media_kmh, :vel_max_kmh,
            :hodometro_inicial, :hodometro_final, :distancia_hodometro_m,
            :amostras, :pontos_json, :source_device, :origem_dados, :encerrado
          )
        ");

        $stmt->execute([
          ':sepultamento_id' => $sepultamentoId,
          ':tipo' => $tipoTelemetria,
          ':agente' => $agente,
          ':falecido' => $falecido,

          ':veiculo_nome' => $veiculoNomeManual,
          ':placa' => null,
          ':id_veiculo_itrack' => null,
          ':id_rastreador_itrack' => null,
          ':nome_motorista' => asNull($json['nome_motorista'] ?? null),
          ':veiculo_obs' => asNull($obsSemPlaca),

          ':inicio_ts' => $inicioMysql,
          ':inicio_lat' => null,
          ':inicio_lng' => null,

          ':fim_ts' => $fimMysql,
          ':fim_lat' => null,
          ':fim_lng' => null,

          ':distancia_km' => null,
          ':duracao_seg' => max(1, strtotime($fimMysql) - strtotime($inicioMysql)),
          ':vel_media_kmh' => null,
          ':vel_max_kmh' => null,

          ':hodometro_inicial' => null,
          ':hodometro_final' => null,
          ':distancia_hodometro_m' => null,

          ':amostras' => 0,
          ':pontos_json' => null,
          ':source_device' => 'sem_rastreador',
          ':origem_dados' => 'manual_sem_rota',
          ':encerrado' => 1,
        ]);

        $telemetriaId = (int)$pdo->lastInsertId();

        responder([
          'sucesso' => true,
          'id' => $telemetriaId,
          'origem_dados' => 'manual_sem_rota',
          'source_device' => 'sem_rastreador',
          'placa' => null,
          'amostras' => 0,
          'msg' => 'Telemetria gravada sem rota porque o veículo não possui placa/rastreador.',
        ]);
      }

      $inicio14 = mysql_datetime_to_yyyymmddhhmmss($inicioMysql);
      $fim14 = mysql_datetime_to_yyyymmddhhmmss($fimMysql);

      if (!$inicio14 || !$fim14) {
        responder([
          'erro' => true,
          'msg' => 'Não foi possível converter início/fim para o formato da iTrack.',
        ], 400);
      }

      $veiculoApi = null;
      $consultaHistoricoId = null;
      $distanciaHodometroId = null;
      $jsonHist = null;
      $jsonDist = null;
      $salvoHist = null;
      $salvoDist = null;
      $posicoes = [];
      $pontos = [];
      $erroHistorico = null;
      $erroDistancia = null;

      // 1) Consulta a frota atual para identificar nome, id do veículo e rastreador pela placa.
      try {
        $jsonVeiculos = itrack_get_path('/api/listaveiculos/{{token}}');
        $veiculosData = is_array($jsonVeiculos['data'] ?? null) ? $jsonVeiculos['data'] : [];
        if (count($veiculosData)) {
          salvar_itrack_veiculos($pdo, $veiculosData);
        }
        $veiculoApi = find_itrack_veiculo_by_placa($veiculosData, $placa);
      } catch (Exception $eVeic) {
        // A função itrack_get_path normalmente responde e encerra em erros HTTP.
        // Este catch fica como proteção para exceções inesperadas.
        $veiculoApi = null;
      }

      // Fallback: caso a API de frota não traga o veículo no momento, tenta cache local.
      if (!$veiculoApi) {
        $stmtVeic = $pdo->prepare("SELECT * FROM itrack_veiculos WHERE placa = :placa LIMIT 1");
        $stmtVeic->execute([':placa' => $placa]);
        $veiculoCache = $stmtVeic->fetch();
        if ($veiculoCache) $veiculoApi = $veiculoCache;
      }

      // 2) Consulta histórico detalhado do rastreador pela placa/período.
      // Se o período original retornar menos de 2 pontos, faz uma segunda
      // consulta com janela ampliada. Isso melhora rotas de atendimentos curtos
      // ou quando o horário do atendimento não coincide exatamente com o envio
      // de posições do rastreador.
      $historicoInicioConsultado14 = $inicio14;
      $historicoFimConsultado14 = $fim14;
      $historicoJanelaAmpliada = false;
      $historicoTentativas = [];

      try {
        $pathHist = '/api/historico/detalhado/{{token}}/placa/'
          . rawurlencode($placa) . '/'
          . rawurlencode($inicio14) . '/'
          . rawurlencode($fim14);

        $jsonHist = itrack_get_path($pathHist);
        $salvoHist = salvar_itrack_historico($pdo, $placa, $inicio14, $fim14, $jsonHist);
        $consultaHistoricoId = asIntOrNull($salvoHist['consulta_id'] ?? null);

        $posicoes = itrack_posicoes_from_json($jsonHist);
        $pontos = pontos_from_itrack_posicoes($posicoes);

        $historicoTentativas[] = [
          'tipo' => 'periodo_original',
          'inicio' => $inicio14,
          'fim' => $fim14,
          'posicoes' => count($posicoes),
          'pontos_validos' => count($pontos),
          'consulta_id' => $consultaHistoricoId,
        ];

        if (count($pontos) < 2) {
          $inicioAmpliado = new DateTime($inicioMysql);
          $fimAmpliado = new DateTime($fimMysql);

          $inicioAmpliado->modify('-30 minutes');
          $fimAmpliado->modify('+30 minutes');

          $inicioAmpliado14 = date_to_yyyymmddhhmmss($inicioAmpliado);
          $fimAmpliado14 = date_to_yyyymmddhhmmss($fimAmpliado);

          $pathHistAmpliado = '/api/historico/detalhado/{{token}}/placa/'
            . rawurlencode($placa) . '/'
            . rawurlencode($inicioAmpliado14) . '/'
            . rawurlencode($fimAmpliado14);

          $jsonHistAmpliado = itrack_get_path($pathHistAmpliado);
          $salvoHistAmpliado = salvar_itrack_historico($pdo, $placa, $inicioAmpliado14, $fimAmpliado14, $jsonHistAmpliado);
          $consultaHistoricoIdAmpliado = asIntOrNull($salvoHistAmpliado['consulta_id'] ?? null);

          $posicoesAmpliadas = itrack_posicoes_from_json($jsonHistAmpliado);
          $pontosAmpliados = pontos_from_itrack_posicoes($posicoesAmpliadas);

          $historicoTentativas[] = [
            'tipo' => 'periodo_ampliado_30min',
            'inicio' => $inicioAmpliado14,
            'fim' => $fimAmpliado14,
            'posicoes' => count($posicoesAmpliadas),
            'pontos_validos' => count($pontosAmpliados),
            'consulta_id' => $consultaHistoricoIdAmpliado,
          ];

          // Usa a janela ampliada somente se ela trouxer mais pontos válidos.
          if (count($pontosAmpliados) > count($pontos)) {
            $jsonHist = $jsonHistAmpliado;
            $salvoHist = $salvoHistAmpliado;
            $consultaHistoricoId = $consultaHistoricoIdAmpliado ?: $consultaHistoricoId;
            $posicoes = $posicoesAmpliadas;
            $pontos = $pontosAmpliados;
            $historicoInicioConsultado14 = $inicioAmpliado14;
            $historicoFimConsultado14 = $fimAmpliado14;
            $historicoJanelaAmpliada = true;
          }
        }
      } catch (Exception $eHist) {
        $erroHistorico = $eHist->getMessage();
        $posicoes = [];
        $pontos = [];
      }

      // 3) Consulta distância/hodômetro oficial, quando disponível.
      $distRow = null;
      try {
        $pathDist = '/api/relatorios/distanciapercorrida/hodometro/{{token}}/placa/'
          . rawurlencode($placa) . '/'
          . rawurlencode($inicio14) . '/'
          . rawurlencode($fim14);

        $jsonDist = itrack_get_path($pathDist);
        $salvoDist = salvar_itrack_distancia($pdo, $placa, $inicio14, $fim14, $jsonDist);
        $distanciaHodometroId = asIntOrNull($salvoDist['id'] ?? null);
        $distRow = dist_row_from_itrack_distancia_json($jsonDist, $placa);
      } catch (Exception $eDist) {
        $erroDistancia = $eDist->getMessage();
        $distRow = null;
      }

      // 4) Estatísticas da rota.
      $temRota = count($pontos) >= 2;
      $distCalcKm = null;
      $durCalc = null;
      $velMedCalc = null;
      $velMaxCalc = null;

      if ($temRota) {
        [$distCalcKm, $durCalc, $velMedCalc, $velMaxCalc] = stats_from_points($pontos);
      }

      $distanciaHodometroM = metros_from_dist_row($distRow);
      $distanciaKm = $distCalcKm !== null ? round($distCalcKm, 3) : null;

      // Quando o relatório oficial de hodômetro vier com distância, ele é mais confiável.
      if ($distanciaHodometroM !== null && $distanciaHodometroM >= 0) {
        $distanciaKm = round($distanciaHodometroM / 1000, 3);
      }

      $hodometroInicial = null;
      $hodometroFinal = null;

      if (is_array($distRow)) {
        $hodometroInicial = asIntOrNull($distRow['hodometroInicial'] ?? ($distRow['hodometro_inicial'] ?? null));
        $hodometroFinal = asIntOrNull($distRow['hodometroFinal'] ?? ($distRow['hodometro_final'] ?? null));
      }

      // Fallback de hodômetro pelas posições.
      if ($hodometroInicial === null || $hodometroFinal === null) {
        $hods = [];
        foreach ($posicoes as $p) {
          if (isset($p['hodometro']) && is_numeric($p['hodometro'])) $hods[] = (int)$p['hodometro'];
        }
        if (count($hods)) {
          if ($hodometroInicial === null) $hodometroInicial = $hods[0];
          if ($hodometroFinal === null) $hodometroFinal = $hods[count($hods) - 1];
        }
      }

      if ($distanciaHodometroM === null && $hodometroInicial !== null && $hodometroFinal !== null) {
        $distanciaHodometroM = max(0, $hodometroFinal - $hodometroInicial);
      }

      $amostras = count($pontos);
      $inicioLat = $temRota ? ($pontos[0]['lat'] ?? null) : null;
      $inicioLng = $temRota ? ($pontos[0]['lng'] ?? null) : null;
      $fimLat = $temRota ? ($pontos[$amostras - 1]['lat'] ?? null) : null;
      $fimLng = $temRota ? ($pontos[$amostras - 1]['lng'] ?? null) : null;

      $inicioRealTs = ($temRota && !empty($pontos[0]['t'])) ? date('Y-m-d H:i:s', (int)$pontos[0]['t']) : $inicioMysql;
      $fimRealTs = ($temRota && !empty($pontos[$amostras - 1]['t'])) ? date('Y-m-d H:i:s', (int)$pontos[$amostras - 1]['t']) : $fimMysql;

      $veiculoNome = asNull($json['veiculo_nome'] ?? null) ?: veiculo_itrack_nome($veiculoApi);
      $idVeiculoItrack = asIntOrNull($json['id_veiculo_itrack'] ?? null) ?: veiculo_itrack_id($veiculoApi);
      $idRastreadorItrack = asNull($json['id_rastreador_itrack'] ?? null) ?: veiculo_itrack_rastreador($veiculoApi);
      $nomeMotorista = asNull($json['nome_motorista'] ?? null) ?: veiculo_itrack_motorista($veiculoApi);

      // Se o histórico detalhado trouxer motorista nas posições, usa o primeiro nome válido como fallback.
      if (!$nomeMotorista) {
        foreach ($posicoes as $p) {
          $m = trim((string)($p['nomeMotorista'] ?? ($p['nome_motorista'] ?? '')));
          if ($m !== '' && strtolower($m) !== 'null' && strtolower($m) !== 'undefined') {
            $nomeMotorista = $m;
            break;
          }
        }
      }

      $pontosJsonToStore = $temRota
        ? json_encode($pontos, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
        : null;

      $origemDados = $temRota ? 'itrack' : 'itrack_sem_pontos';
      $sourceDevice = 'rastreador';
      $obsSemPontos = '';
      if (!$temRota) {
        $obsSemPontos = 'iTrack não retornou posições suficientes no período, mesmo após tentativa com janela ampliada; registro gravado sem rota.';
        if ($erroHistorico) $obsSemPontos .= ' Erro histórico: ' . $erroHistorico;
        if ($erroDistancia) $obsSemPontos .= ' Erro distância: ' . $erroDistancia;
      }
      $veiculoObsFinal = trim(($veiculoObsBase ? $veiculoObsBase . ' | ' : '') . $obsSemPontos);

      $stmt = $pdo->prepare("
        INSERT INTO telemetria
        (
          sepultamento_id, tipo, agente, falecido,
          veiculo_nome, placa, id_veiculo_itrack, id_rastreador_itrack,
          nome_motorista, veiculo_obs,
          inicio_ts, inicio_lat, inicio_lng,
          fim_ts, fim_lat, fim_lng,
          distancia_km, duracao_seg, vel_media_kmh, vel_max_kmh,
          hodometro_inicial, hodometro_final, distancia_hodometro_m,
          amostras, pontos_json, source_device, origem_dados, encerrado
        )
        VALUES
        (
          :sepultamento_id, :tipo, :agente, :falecido,
          :veiculo_nome, :placa, :id_veiculo_itrack, :id_rastreador_itrack,
          :nome_motorista, :veiculo_obs,
          :inicio_ts, :inicio_lat, :inicio_lng,
          :fim_ts, :fim_lat, :fim_lng,
          :distancia_km, :duracao_seg, :vel_media_kmh, :vel_max_kmh,
          :hodometro_inicial, :hodometro_final, :distancia_hodometro_m,
          :amostras, :pontos_json, :source_device, :origem_dados, :encerrado
        )
      ");

      $stmt->execute([
        ':sepultamento_id' => $sepultamentoId,
        ':tipo' => $tipoTelemetria,
        ':agente' => $agente,
        ':falecido' => $falecido,

        ':veiculo_nome' => asNull($veiculoNome),
        ':placa' => $placa,
        ':id_veiculo_itrack' => $idVeiculoItrack,
        ':id_rastreador_itrack' => asNull($idRastreadorItrack),
        ':nome_motorista' => asNull($nomeMotorista),
        ':veiculo_obs' => asNull($veiculoObsFinal),

        ':inicio_ts' => $inicioRealTs,
        ':inicio_lat' => asFloatOrNull($inicioLat),
        ':inicio_lng' => asFloatOrNull($inicioLng),

        ':fim_ts' => $fimRealTs,
        ':fim_lat' => asFloatOrNull($fimLat),
        ':fim_lng' => asFloatOrNull($fimLng),

        ':distancia_km' => $distanciaKm,
        ':duracao_seg' => $durCalc !== null ? (int)$durCalc : max(1, strtotime($fimMysql) - strtotime($inicioMysql)),
        ':vel_media_kmh' => $velMedCalc !== null ? round($velMedCalc, 2) : null,
        ':vel_max_kmh' => $velMaxCalc !== null ? round($velMaxCalc, 2) : null,

        ':hodometro_inicial' => $hodometroInicial,
        ':hodometro_final' => $hodometroFinal,
        ':distancia_hodometro_m' => $distanciaHodometroM,

        ':amostras' => $amostras,
        ':pontos_json' => $pontosJsonToStore,
        ':source_device' => $sourceDevice,
        ':origem_dados' => $origemDados,
        ':encerrado' => 1,
      ]);

      $telemetriaId = (int)$pdo->lastInsertId();
      $vinculoId = null;

      // 5) Vincula telemetria local às consultas iTrack, caso a tabela exista.
      if ($consultaHistoricoId || $distanciaHodometroId) {
        try {
          $stmtVinc = $pdo->prepare("
            INSERT INTO telemetria_itrack_vinculos
            (
              telemetria_id, placa,
              consulta_historico_id, distancia_hodometro_id,
              observacao
            )
            VALUES
            (
              :telemetria_id, :placa,
              :consulta_historico_id, :distancia_hodometro_id,
              :observacao
            )
          ");

          $stmtVinc->execute([
            ':telemetria_id' => $telemetriaId,
            ':placa' => $placa,
            ':consulta_historico_id' => $consultaHistoricoId,
            ':distancia_hodometro_id' => $distanciaHodometroId,
            ':observacao' => $temRota
              ? 'Vínculo automático criado por inserir_itrack.'
              : 'Vínculo automático criado por inserir_itrack sem rota suficiente.',
          ]);

          $vinculoId = (int)$pdo->lastInsertId();
        } catch (Exception $eVinc) {
          $vinculoId = null;
        }
      }

      responder([
        'sucesso' => true,
        'id' => $telemetriaId,
        'origem_dados' => $origemDados,
        'source_device' => $sourceDevice,
        'placa' => $placa,
        'inicio' => $inicio14,
        'fim' => $fim14,
        'historico_inicio_consultado' => $historicoInicioConsultado14,
        'historico_fim_consultado' => $historicoFimConsultado14,
        'historico_janela_ampliada' => $historicoJanelaAmpliada,
        'historico_tentativas' => $historicoTentativas,
        'amostras' => $amostras,
        'tem_rota' => $temRota,
        'distancia_km' => $distanciaKm,
        'duracao_seg' => $durCalc !== null ? (int)$durCalc : max(1, strtotime($fimMysql) - strtotime($inicioMysql)),
        'vel_media_kmh' => $velMedCalc !== null ? round($velMedCalc, 2) : null,
        'vel_max_kmh' => $velMaxCalc !== null ? round($velMaxCalc, 2) : null,
        'hodometro_inicial' => $hodometroInicial,
        'hodometro_final' => $hodometroFinal,
        'distancia_hodometro_m' => $distanciaHodometroM,
        'id_veiculo_itrack' => $idVeiculoItrack,
        'id_rastreador_itrack' => $idRastreadorItrack,
        'veiculo_nome' => $veiculoNome,
        'nome_motorista' => $nomeMotorista,
        'consulta_historico_id' => $consultaHistoricoId,
        'distancia_hodometro_id' => $distanciaHodometroId,
        'vinculo_id' => $vinculoId,
        'msg' => $temRota
          ? 'Telemetria gravada com rota iTrack.'
          : 'Telemetria gravada sem rota porque a iTrack não retornou posições suficientes no período, mesmo após tentativa com janela ampliada.',
      ]);
    } catch (Exception $e) {
      responder(['erro' => true, 'msg' => 'Erro ao inserir rota iTrack: ' . (function_exists('paiErroTexto') ? paiErroTexto($e) : $e->getMessage())], 500);
    }
  }

  /* ---------- VINCULAR TELEMETRIA FUNERÁRIA COM CONSULTAS iTRACK ---------- */
  if ($acao === 'vincular_itrack') {
    try {
      $telemetriaId = asIntOrNull($json['telemetria_id'] ?? null);
      $placa = placa_normalizada($json['placa'] ?? '');

      if (!$telemetriaId || !$placa) {
        responder(['erro' => true, 'msg' => 'Informe telemetria_id e placa válida.'], 400);
      }

      $consultaHistoricoId = asIntOrNull($json['consulta_historico_id'] ?? null);
      $distanciaHodometroId = asIntOrNull($json['distancia_hodometro_id'] ?? null);

      $stmt = $pdo->prepare("
        INSERT INTO telemetria_itrack_vinculos
        (
          telemetria_id, placa,
          consulta_historico_id, distancia_hodometro_id,
          observacao
        )
        VALUES
        (
          :telemetria_id, :placa,
          :consulta_historico_id, :distancia_hodometro_id,
          :observacao
        )
      ");

      $stmt->execute([
        ':telemetria_id' => $telemetriaId,
        ':placa' => $placa,
        ':consulta_historico_id' => $consultaHistoricoId,
        ':distancia_hodometro_id' => $distanciaHodometroId,
        ':observacao' => asNull($json['observacao'] ?? null),
      ]);

      responder([
        'sucesso' => true,
        'id' => (int)$pdo->lastInsertId(),
      ]);
    } catch (Exception $e) {
      responder(['erro' => true, 'msg' => 'Erro ao vincular iTrack: ' . (function_exists('paiErroTexto') ? paiErroTexto($e) : $e->getMessage())], 500);
    }
  }

  responder(['erro' => true, 'msg' => 'Ação inválida.'], 400);
}

responder(['erro' => true, 'msg' => 'Requisição inválida.'], 400);
