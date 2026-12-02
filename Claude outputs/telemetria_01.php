<?php
/**
 * telemetria_01.php — Veículos e Rotas: busca automática da frota na iTrack e painel (Uso da Frota,
 * Motoristas, Excessos de velocidade e resumo por atendimento).                                   01/12/2026
 *
 * Linha de comando (cron de hora em hora):
 *   0 * * * * /usr/local/bin/php /home2/pla48587/api.planoassistencialintegrado.com.br/telemetria_01.php sincronizar
 *   Busca as posições de toda a frota (iTrack, histórico por id 0, janelas de até 24 h) desde a última posição
 *   guardada e grava em tel_posicao. Na primeira vez carrega os últimos 59 dias (limite da credencial de integração).
 *
 * Web (login do app + chave telemetria, ou Gestão):
 *   GET  ?action=resumo&de=AAAA-MM-DD&ate=AAAA-MM-DD   → painel inteiro do período
 *   POST ?action=sincronizar                           → busca agora o que falta (até 4 janelas por chamada; o front repete até em_dia)
 *   GET  ?action=rota&ids=1,2,3                         → trajeto de cada etapa (posições do rastreador; sem elas, os pontos gravados)
 *   GET  ?action=veiculos                              → veículos para escolher na etapa (Acompanhamento)
 *
 * 02/12/2026: as etapas também saem do histórico de fases do atendimento (historico_sepultamentos):
 * Indo retirar → Corpo na clínica, Transportando p/ velório → Entrega de corpo, Transportando p/ sepultamento → Chegada.
 * O celular deixou de gravar a etapa em 29/11 e, quando outra pessoa avança a fase em outro aparelho, a etapa nunca fecha.
 * Etapa do histórico tem id negativo (-(atendimento × 10 + 1|2|3)); o veículo vem do rastreador (cartão do motorista
 * ou o veículo de atendimento que andou no horário). Havendo registro do celular para a mesma etapa, ele vale.
 *   GET  ?action=versao                                → versão do arquivo (sem login)
 *
 * 01/12/2026: os veículos vêm do cadastro único do financeiro (fin_veiculo: placa, modelo, uso, combustível,
 * rastreador, consumo de referência). A lista TEL01_VEICULOS abaixo só vale se o cadastro não puder ser lido.
 *
 * Km: pelo hodômetro de cada posição (metros); sem hodômetro, pela distância entre as coordenadas.
 * Etapas: janelas início/fim gravadas na tabela telemetria (remocao, para_velorio, para_sepultamento).
 * Custo: R$/km = preço do litro ÷ km/l do veículo + extras (ARLA, aditivo) por km. Vêm dos abastecimentos lançados no
 * Conecta (fin_abast_lib.php: preço médio dos últimos 15 dias, km/l pelo tanque cheio, consumo de referência do
 * cadastro); sem eles, os valores fixos abaixo. Resposta { erro, msg, dados }.
 */

const TEL01_VERSAO = '2026-12-02k';

if (PHP_SAPI !== 'cli' && (string) ($_GET['action'] ?? '') === 'versao') {
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['erro' => false, 'msg' => 'ok', 'dados' => ['versao' => TEL01_VERSAO]]);
    exit;
}

// ---------------------------------------------------------------- configuração

const TEL01_ITRACK_URL = 'https://www.itrack.com.br/cdouradogps';
// 01/12/2026: o usuário de integração (planopai.api, senha x&^TBp59) respondeu NOT_FOUND para todas as placas:
// a Intertrack não liberou os veículos para ele. Usamos o planopai (o mesmo do telemetria.php e do mapa Ao vivo).
const TEL01_ITRACK_USUARIO = 'planopai';
const TEL01_ITRACK_SENHA = '__SENHA_PLANOPAI__';
const TEL01_LIMITE_VEL = 130;          // km/h: de 130 a 139 amarelo, 140 ou mais vermelho (Gestão, 01/12/2026)
const TEL01_LIMITE_VERMELHO = 140;
const TEL01_CARGA_DIAS = 59;           // primeira carga (a credencial de integração vê até 60 dias)
const TEL01_SOBREPOSICAO_H = 3;        // a cada busca, refaz as últimas 3 h (posições que chegam atrasadas)
const TEL01_TZ = 'America/Bahia';
// 01/12/2026: até onde a busca já foi e se a iTrack responde pela frota (id 0) ou só placa por placa
define('TEL01_CURSOR', (is_dir('/home2/pla48587') ? '/home2/pla48587' : sys_get_temp_dir()) . '/tel01_cursor.json');

// Preço do litro (01/12/2026). Vale até haver abastecimentos lançados no Conecta.
const TEL01_PRECO = ['gasolina' => 6.85, 'etanol' => 4.70, 'diesel' => 7.35];

// Reserva: veículos com rastreador (nome, uso, combustível, km/l) se o fin_veiculo não puder ser lido.
const TEL01_VEICULOS = [
    'SKT5G28' => ['Hilux nova 5G28', 'atendimento', 'diesel', 9.0],
    'QTV4I21' => ['Hilux 4I21', 'atendimento', 'diesel', 10.6],
    'RCQ5B26' => ['Saveiro nova 5B26', 'atendimento', 'gasolina', 8.0],
    'ONQ6794' => ['Saveiro 6794', 'atendimento', 'gasolina', 10.5],
    'RDR8G25' => ['Strada 8G25', 'atendimento', 'gasolina', 11.0],
    'TGZ9D91' => ['Montana 9D91', 'apoio', 'etanol', 8.5],
    'PRY7H63' => ['S10 7H63', 'atendimento', 'diesel', 9.0],
    'OZP9875' => ['Doblô 9875', 'atendimento', 'gasolina', 9.0],
    'RDG9I70' => ['Sprinter 9I70', 'atendimento', 'diesel', 8.0],
    'PLV6H34' => ['Ducato 6H34', 'atendimento', 'diesel', 8.0],
];

const TEL01_ETAPAS = ['remocao', 'para_velorio', 'para_sepultamento'];

/**
 * 01/12/2026: frota com rastreador lida do cadastro do financeiro (fin_veiculo), no mesmo formato da lista reserva:
 * placa => [nome, uso ('atendimento' | 'apoio'), combustível de preço, km/l de referência].
 * Apoio, diretoria e cobrança não contam como veículo de atendimento. Flex usa o preço da gasolina.
 */
function tel01Frota(?PDO $pdo = null): array
{
    static $frota = null;
    if ($frota !== null) {
        return $frota;
    }
    if ($pdo === null) {
        return TEL01_VEICULOS;
    }
    $lista = [];
    try {
        $rs = $pdo->query("SELECT placa, modelo, uso, combustivel, km_litro_ref FROM fin_veiculo
                           WHERE ativo = 1 AND rastreador = 1 AND CHAR_LENGTH(placa) = 7 ORDER BY modelo, placa");
        foreach ($rs->fetchAll() as $r) {
            $pl = tel01Placa($r['placa']);
            if ($pl === '') {
                continue;
            }
            $res = TEL01_VEICULOS[$pl] ?? null;
            $comb = (string) ($r['combustivel'] ?? '');
            $comb = $comb === 'flex' ? 'gasolina' : ($comb !== '' ? $comb : ($res[2] ?? null));
            $uso = in_array((string) $r['uso'], ['APOIO', 'DIRETORIA', 'COBRANCA'], true) ? 'apoio' : 'atendimento';
            $kml = (float) ($r['km_litro_ref'] ?? 0) ?: ($res[3] ?? null);
            $lista[$pl] = [trim((string) $r['modelo']) . ' ' . substr($pl, -4), $uso, $comb, $kml];
        }
    } catch (Throwable $e) {
        error_log('[telemetria_01] fin_veiculo: ' . $e->getMessage());
        $lista = [];
    }
    return $frota = ($lista ?: TEL01_VEICULOS);
}

/**
 * 01/12/2026: o telemetria.php recusava placa Mercosul (ABC1D23) e gravava a etapa sem placa, só com o nome do veículo.
 * Aqui a placa é descoberta pelo nome (HILUX, SAVEIRO...); com dois do mesmo modelo, vale o que rodou no horário da etapa.
 */
function tel01SemAcento(string $s): string
{
    $t = @iconv('UTF-8', 'ASCII//TRANSLIT', $s);
    return strtoupper($t !== false ? $t : $s);
}

function tel01PlacaDaEtapa(PDO $pdo, string $placa, string $nome, string $ini, string $fim): string
{
    static $cache = [];
    $p = tel01Placa($placa);
    if ($p !== '') {
        return $p;
    }
    $n = tel01SemAcento($nome);
    if ($n === '' || strpos($n, 'OUTRA') !== false) {
        return '';
    }
    $chave = $n . '|' . $ini . '|' . $fim;
    if (isset($cache[$chave])) {
        return $cache[$chave];
    }
    $cand = [];
    foreach (tel01Frota($pdo) as $pl => $v) {
        $modelo = preg_replace('/[^A-Z0-9]/', '', explode(' ', tel01SemAcento($v[0]))[0]);
        if ($modelo !== '' && strpos(preg_replace('/[^A-Z0-9]/', '', $n), $modelo) !== false) {
            $cand[] = $pl;
        }
        // o nome às vezes vem com o final da placa (ex.: "HILUX 4I21")
        if (strpos(preg_replace('/[^A-Z0-9]/', '', $n), substr($pl, -4)) !== false) {
            return $cache[$chave] = $pl;
        }
    }
    if (count($cand) === 1) {
        return $cache[$chave] = $cand[0];
    }
    $melhor = '';
    $maior = 0;
    if ($cand) {
        $st = $pdo->prepare('SELECT MAX(hod) - MIN(hod) AS rodou, COUNT(*) AS n FROM tel_posicao WHERE placa = :p AND dh BETWEEN :ini AND :fim AND hod > 0');
        foreach ($cand as $pl) {
            $st->execute([':p' => $pl, ':ini' => $ini, ':fim' => $fim]);
            $r = $st->fetch();
            $rodou = (int) ($r['rodou'] ?? 0);
            if ($rodou > $maior) {
                $maior = $rodou;
                $melhor = $pl;
            }
        }
    }
    return $cache[$chave] = ($maior >= 200 ? $melhor : '');
}

/**
 * 01/12/2026: por que a etapa ficou sem veículo identificado (em vez de dizer só "sem rastreador").
 * Casos vistos em novembro: etapa aberta e fechada no mesmo minuto (sem horário para cruzar com o rastreador)
 * e veículo escolhido no app que não rodou no horário (ex.: DUCATO com as duas paradas).
 */
function tel01MotivoSemPlaca(string $nome, ?string $ini, ?string $fim): string
{
    $n = tel01SemAcento($nome);
    if (trim($n) === '') {
        return 'veículo não informado na etapa';
    }
    if (strpos($n, 'OUTRA') !== false) {
        return 'outra empresa';
    }
    $dur = ($ini && $fim) ? strtotime($fim) - strtotime($ini) : 0;
    if ($dur < 120) {
        return 'etapa aberta e fechada no mesmo minuto';
    }
    $limpo = preg_replace('/[^A-Z0-9]/', '', $n);
    foreach (tel01Frota() as $pl => $v) {
        $modelo = preg_replace('/[^A-Z0-9]/', '', explode(' ', tel01SemAcento($v[0]))[0]);
        if (($modelo !== '' && strpos($limpo, $modelo) !== false) || strpos($limpo, substr($pl, -4)) !== false) {
            return 'nenhum ' . trim(explode(' ', $n)[0]) . ' rodou no horário da etapa';
        }
    }
    return 'veículo sem rastreador';
}

const TEL01_PARES_FASE = ['fase01' => ['fase02', 'remocao', 1], 'fase07' => ['fase08', 'para_velorio', 2], 'fase09' => ['fase10', 'para_sepultamento', 3]];

/**
 * 02/12/2026: veículo da etapa montada pelo histórico. Entre os veículos de atendimento, vale o que leu o cartão de quem
 * iniciou a fase; sem isso, o que mais rodou no horário (pelo menos 200 m). Devolve [placa, motivo se não achou].
 */
function tel01PlacaPorHorario(PDO $pdo, string $ini, string $fim, string $usuario): array
{
    if (strtotime($fim) - strtotime($ini) < 120) {
        return ['', 'etapa aberta e fechada no mesmo minuto'];
    }
    $a = date('Y-m-d H:i:s', strtotime($ini) - 180);
    $b = date('Y-m-d H:i:s', strtotime($fim) + 180);
    $nome = explode(' ', trim(tel01SemAcento($usuario)))[0] ?? '';
    $st = $pdo->prepare('SELECT MAX(hod) - MIN(hod) AS rodou FROM tel_posicao WHERE placa = :p AND dh BETWEEN :a AND :b AND hod > 0');
    $stM = $pdo->prepare('SELECT DISTINCT motorista FROM tel_posicao WHERE placa = :p AND dh BETWEEN :a AND :b AND motorista IS NOT NULL AND motorista <> \'\'');
    $porCartao = ['', -1];
    $porKm = ['', 0];
    foreach (tel01Frota($pdo) as $pl => $v) {
        if ($v[1] !== 'atendimento') {
            continue;
        }
        $st->execute([':p' => $pl, ':a' => $a, ':b' => $b]);
        $rodou = (int) ($st->fetchColumn() ?: 0);
        if ($nome !== '' && strlen($nome) >= 3) {
            $stM->execute([':p' => $pl, ':a' => $a, ':b' => $b]);
            foreach ($stM->fetchAll(PDO::FETCH_COLUMN) as $m) {
                if (strpos(tel01SemAcento((string) $m), $nome) === 0 && $rodou > $porCartao[1]) {
                    $porCartao = [$pl, $rodou];
                }
            }
        }
        if ($rodou > $porKm[1]) {
            $porKm = [$pl, $rodou];
        }
    }
    if ($porCartao[0] !== '') {
        return [$porCartao[0], null];
    }
    if ($porKm[1] >= 200) {
        return [$porKm[0], null];
    }
    return ['', 'nenhum veículo de atendimento rodou no horário da etapa'];
}

/**
 * 02/12/2026: etapas de deslocamento pelo histórico de fases, no formato das linhas da tabela telemetria.
 * $sepIds limita a alguns atendimentos (rota); sem ele, as etapas que tocam o período.
 */
function tel01EtapasHistorico(PDO $pdo, string $ini, string $fim, array $sepIds = []): array
{
    static $temTabela = null;
    if ($temTabela === null) {
        try {
            $pdo->query('SELECT 1 FROM historico_sepultamentos LIMIT 1');
            $temTabela = true;
        } catch (Throwable $e) {
            $temTabela = false;
        }
    }
    if (!$temTabela) {
        return [];
    }
    $fases = "'fase01','fase02','fase07','fase08','fase09','fase10'";
    $params = [];
    $sql = "SELECT h.sepultamento_id, h.status_novo, h.datahora, h.usuario, s.falecido
            FROM historico_sepultamentos h LEFT JOIN sepultamentos s ON s.id = h.sepultamento_id
            WHERE h.status_novo IN ($fases) AND COALESCE(h.desfeita, 0) = 0";
    if ($sepIds) {
        $sepIds = array_values(array_unique(array_map('intval', $sepIds)));
        $sql .= ' AND h.sepultamento_id IN (' . implode(',', array_fill(0, count($sepIds), '?')) . ')';
        $params = $sepIds;
    } else {
        $sql .= ' AND h.datahora BETWEEN ? AND ?';
        $params = [date('Y-m-d H:i:s', strtotime($ini) - 2 * 86400), date('Y-m-d H:i:s', strtotime($fim) + 86400)];
    }
    $sql .= ' ORDER BY h.sepultamento_id, h.datahora, h.id';
    try {
        $st = $pdo->prepare($sql);
        $st->execute($params);
        $linhas = $st->fetchAll();
    } catch (Throwable $e) {
        error_log('[telemetria_01] historico: ' . $e->getMessage());
        return [];
    }
    $out = [];
    $aberta = [];
    foreach ($linhas as $h) {
        $sep = (int) $h['sepultamento_id'];
        $fase = (string) $h['status_novo'];
        if (isset(TEL01_PARES_FASE[$fase])) {
            $aberta[$sep][$fase] = $h; // vale o último início antes do fim
            continue;
        }
        foreach (TEL01_PARES_FASE as $inicio => [$fimFase, $tipo, $k]) {
            if ($fimFase !== $fase || empty($aberta[$sep][$inicio])) {
                continue;
            }
            $h0 = $aberta[$sep][$inicio];
            unset($aberta[$sep][$inicio]);
            $iniTs = (string) $h0['datahora'];
            $fimTs = (string) $h['datahora'];
            if (!$sepIds && ($fimTs < $ini || $iniTs > $fim)) {
                continue;
            }
            [$placa, $motivo] = tel01PlacaPorHorario($pdo, $iniTs, $fimTs, (string) $h0['usuario']);
            $out[] = [
                'id' => -($sep * 10 + $k), 'sepultamento_id' => $sep, 'tipo' => $tipo,
                'agente' => (string) $h0['usuario'], 'falecido' => (string) ($h0['falecido'] ?? ''),
                'placa' => $placa, 'veiculo_nome' => $placa !== '' ? '' : 'Não identificado',
                'inicio_ts' => $iniTs, 'fim_ts' => $fimTs, 'pontos_json' => null, 'distancia_km' => null,
                'motivo' => $motivo, 'origem_etapa' => 'historico',
            ];
        }
    }
    return $out;
}

// ---------------------------------------------------------------- funções

function tel01Placa($p): string
{
    return preg_replace('/[^A-Z0-9]/', '', strtoupper(trim((string) $p)));
}

function tel01PlacaTraco(string $p): string
{
    return strlen($p) === 7 ? substr($p, 0, 3) . '-' . substr($p, 3) : $p;
}

/** Nome em caixa normal (só a primeira letra maiúscula), ligações em minúsculas. */
function tel01Nome(string $s): string
{
    $s = trim(preg_replace('/\s+/', ' ', $s));
    if ($s === '') {
        return '';
    }
    $s = mb_convert_case(mb_strtolower($s, 'UTF-8'), MB_CASE_TITLE, 'UTF-8');
    return preg_replace_callback('/ (De|Da|Do|Dos|Das|E) /u', fn($m) => ' ' . mb_strtolower($m[1], 'UTF-8') . ' ', $s);
}

function tel01DataApi($v): ?string
{
    $v = trim((string) $v);
    if (preg_match('/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2}):(\d{2})$/', $v, $m)) {
        return "{$m[3]}-{$m[2]}-{$m[1]} {$m[4]}:{$m[5]}:{$m[6]}";
    }
    if (preg_match('/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/', $v, $m)) {
        return "{$m[1]}-{$m[2]}-{$m[3]} {$m[4]}:{$m[5]}:{$m[6]}";
    }
    return null;
}

function tel01Hav(float $la1, float $lo1, float $la2, float $lo2): float
{
    $r = 6371.0;
    $dLa = deg2rad($la2 - $la1);
    $dLo = deg2rad($lo2 - $lo1);
    $a = sin($dLa / 2) ** 2 + cos(deg2rad($la1)) * cos(deg2rad($la2)) * sin($dLo / 2) ** 2;
    return 2 * $r * asin(min(1, sqrt($a)));
}

function tel01Http(string $url, ?array $json = null): array
{
    $ch = curl_init();
    $op = [CURLOPT_URL => $url, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 60, CURLOPT_FOLLOWLOCATION => true];
    if ($json !== null) {
        $op[CURLOPT_POST] = true;
        $op[CURLOPT_HTTPHEADER] = ['Content-Type: application/json'];
        $op[CURLOPT_POSTFIELDS] = json_encode($json, JSON_UNESCAPED_UNICODE);
    }
    curl_setopt_array($ch, $op);
    $resp = curl_exec($ch);
    $err = curl_error($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($err) {
        throw new RuntimeException('iTrack não respondeu: ' . $err);
    }
    $j = json_decode((string) $resp, true);
    if (!is_array($j)) {
        throw new RuntimeException('iTrack devolveu uma resposta inválida (HTTP ' . $code . ').');
    }
    return $j;
}

function tel01Token(): string
{
    static $tk = null;
    if ($tk) {
        return $tk;
    }
    $j = tel01Http(TEL01_ITRACK_URL . '/api/loginService', ['usuario' => TEL01_ITRACK_USUARIO, 'senha' => TEL01_ITRACK_SENHA]);
    if (strtoupper((string) ($j['mensagem'] ?? '')) !== 'SUCCESSFUL' || empty($j['token'])) {
        throw new RuntimeException('Login na iTrack recusado (' . ($j['mensagem'] ?? 'sem mensagem') . ').');
    }
    return $tk = (string) $j['token'];
}

/** Converte as posições de uma resposta da iTrack em linhas e grava em tel_posicao (INSERT IGNORE). */
function tel01Gravar(PDO $pdo, array $data): int
{
    $linhas = [];
    foreach ($data as $item) {
        $placa = tel01Placa($item['veiculo']['placa'] ?? '');
        if ($placa === '') {
            continue;
        }
        foreach ((array) ($item['posicoes'] ?? []) as $p) {
            $dh = tel01DataApi($p['dataHoraPosicao'] ?? '');
            if (!$dh) {
                continue;
            }
            $ev = [];
            foreach ((array) ($p['eventos'] ?? []) as $e) {
                $d = trim((string) ($e['descricaoEvento'] ?? ''));
                if ($d !== '') {
                    $ev[] = $d;
                }
            }
            $linhas[] = [
                $placa, $dh,
                is_numeric($p['latitude'] ?? null) ? (float) $p['latitude'] : null,
                is_numeric($p['longitude'] ?? null) ? (float) $p['longitude'] : null,
                is_numeric($p['velocidade'] ?? null) ? (int) round((float) $p['velocidade']) : null,
                is_numeric($p['ignicao'] ?? null) ? (int) $p['ignicao'] : null,
                is_numeric($p['gps'] ?? null) ? (int) $p['gps'] : null,
                is_numeric($p['hodometro'] ?? null) ? (int) round((float) $p['hodometro']) : null,
                mb_substr(trim((string) ($p['nomeMotorista'] ?? '')), 0, 80) ?: null,
                mb_substr(trim((string) ($p['localizacao'] ?? '')), 0, 160) ?: null,
                $ev ? mb_substr(implode(', ', array_unique($ev)), 0, 255) : null,
            ];
        }
    }
    foreach (array_chunk($linhas, 200) as $lote) {
        $sql = 'INSERT IGNORE INTO tel_posicao (placa, dh, lat, lng, vel, ign, gps, hod, motorista, local, eventos) VALUES '
            . implode(',', array_fill(0, count($lote), '(?,?,?,?,?,?,?,?,?,?,?)'));
        $pdo->prepare($sql)->execute(array_merge(...$lote));
    }
    return count($linhas);
}

/** Frota inteira (id 0), janela de até 24 h, paginada. Devolve [posições, mensagem da iTrack]. */
function tel01BuscarFrota(PDO $pdo, DateTime $ini, DateTime $fim): array
{
    $tk = rawurlencode(tel01Token());
    $total = 0;
    $msgIt = '';
    for ($pag = 0; $pag < 300; $pag++) {
        $url = TEL01_ITRACK_URL . "/api/historico/detalhado/{$tk}/id/0/" . $ini->format('YmdHis') . '/' . $fim->format('YmdHis') . "?page={$pag}&size=1000";
        $j = tel01Http($url);
        $msgIt = (string) ($j['mensagem'] ?? '');
        $msg = strtoupper($msgIt);
        if (strpos($msg, 'NOT_FOUND') === 0) {
            break;
        }
        if ($msg !== 'SUCCESSFUL') {
            throw new RuntimeException('iTrack (frota): ' . ($msgIt ?: 'resposta sem mensagem'));
        }
        $n = 0;
        foreach ((array) ($j['data'] ?? []) as $item) {
            $n += count((array) ($item['posicoes'] ?? []));
        }
        $total += tel01Gravar($pdo, (array) ($j['data'] ?? []));
        if ($n < 1000) {
            break;
        }
    }
    return [$total, $msgIt];
}

/** Uma placa por vez (histórico por placa, janela de até 7 dias). Devolve [posições, mensagens por placa]. */
function tel01BuscarPlacas(PDO $pdo, DateTime $ini, DateTime $fim): array
{
    $tk = rawurlencode(tel01Token());
    $total = 0;
    $msgs = [];
    foreach (array_keys(tel01Frota($pdo)) as $placa) {
        $url = TEL01_ITRACK_URL . "/api/historico/detalhado/{$tk}/placa/" . rawurlencode(tel01PlacaTraco($placa)) . '/' . $ini->format('YmdHis') . '/' . $fim->format('YmdHis');
        try {
            $j = tel01Http($url);
        } catch (Throwable $e) {
            $msgs[$placa] = $e->getMessage();
            continue;
        }
        $m = (string) ($j['mensagem'] ?? '');
        $msgs[$placa] = $m;
        if (strtoupper($m) === 'SUCCESSFUL') {
            $total += tel01Gravar($pdo, (array) ($j['data'] ?? []));
        }
    }
    return [$total, $msgs];
}

function tel01Cursor(): array
{
    $c = is_file(TEL01_CURSOR) ? json_decode((string) @file_get_contents(TEL01_CURSOR), true) : null;
    return is_array($c) ? $c : [];
}

function tel01CursorSalvar(array $c): void
{
    @file_put_contents(TEL01_CURSOR, json_encode($c, JSON_UNESCAPED_UNICODE));
}

/**
 * Busca o que falta desde onde parou (arquivo do cursor; sem ele, a última posição; sem nada, 59 dias atrás).
 * Modo "frota" (id 0) quando a iTrack devolve posições assim; senão "placa" (uma consulta por veículo).
 * O cursor avança mesmo quando a janela vem vazia, para não recomeçar sempre do mesmo dia.
 */
function tel01Sincronizar(PDO $pdo, int $maxJanelas, int $limiteSeg): array
{
    $tz = new DateTimeZone(TEL01_TZ);
    $agora = new DateTime('now', $tz);
    $limite = (clone $agora)->modify('-' . TEL01_CARGA_DIAS . ' days')->setTime(0, 0, 0);
    $cur = tel01Cursor();
    if (($cur['usuario'] ?? '') !== TEL01_ITRACK_USUARIO) {
        $cur = ['usuario' => TEL01_ITRACK_USUARIO]; // outro usuário da iTrack: busca de novo desde o começo
        tel01CursorSalvar($cur);
    }
    $ult = $pdo->query('SELECT MAX(dh) FROM tel_posicao')->fetchColumn();
    if (!empty($cur['ate'])) {
        $ini = new DateTime((string) $cur['ate'], $tz);
    } elseif ($ult) {
        $ini = new DateTime((string) $ult, $tz);
    } else {
        $ini = clone $limite;
    }
    $ini->modify('-' . TEL01_SOBREPOSICAO_H . ' hours');
    if ($ini < $limite) {
        $ini = clone $limite;
    }

    // modo: testa a frota (id 0) nas últimas 24 h uma vez
    $modo = $cur['modo'] ?? null;
    $diag = [];
    if (!in_array($modo, ['frota', 'placa'], true)) {
        try {
            [$n, $m] = tel01BuscarFrota($pdo, (clone $agora)->modify('-23 hours -50 minutes'), $agora);
        } catch (Throwable $e) {
            [$n, $m] = [0, $e->getMessage()];
        }
        $modo = $n > 0 ? 'frota' : 'placa';
        $diag['frota_24h'] = ['posicoes' => $n, 'mensagem' => $m];
        $cur['modo'] = $modo;
        tel01CursorSalvar($cur);
    }

    $t0 = time();
    $janelas = 0;
    $posicoes = 0;
    $msgs = [];
    while ($ini < $agora && $janelas < $maxJanelas && (time() - $t0) < $limiteSeg) {
        $fim = (clone $ini)->modify($modo === 'frota' ? '+23 hours +50 minutes' : '+6 days +23 hours');
        if ($fim > $agora) {
            $fim = clone $agora;
        }
        if ($modo === 'frota') {
            [$n, $m] = tel01BuscarFrota($pdo, $ini, $fim);
            $msgs = ['frota' => $m];
        } else {
            [$n, $m] = tel01BuscarPlacas($pdo, $ini, $fim);
            $msgs = $m;
        }
        $posicoes += $n;
        $janelas++;
        $cur['ate'] = $fim->format('Y-m-d H:i:s');
        tel01CursorSalvar($cur);
        $ini = (clone $fim)->modify('+1 second');
    }
    return [
        'modo' => $modo,
        'janelas' => $janelas,
        'posicoes' => $posicoes,
        'em_dia' => $ini >= $agora,
        'buscado_ate' => $cur['ate'] ?? null,
        'ultima_posicao' => $pdo->query('SELECT MAX(dh) FROM tel_posicao')->fetchColumn() ?: null,
        'mensagens_itrack' => $msgs,
        'diagnostico' => $diag,
    ];
}

/** Consumo e custo por veículo vindos do abastecimento (se as tabelas existirem). */
function tel01Consumo(PDO $pdo): array
{
    static $c = null;
    if ($c === null) {
        $c = [];
        if (is_file(__DIR__ . '/fin_abast_lib.php')) {
            require_once __DIR__ . '/fin_abast_lib.php';
            try {
                $c = fabConsumo($pdo);
            } catch (Throwable $e) {
                $c = [];
            }
        }
    }
    return $c;
}

function tel01Veiculo(string $placa, array $cons = []): array
{
    $v = tel01Frota()[$placa] ?? null;
    $comb = $v[2] ?? null;
    $kml = $v[3] ?? null;
    $preco = $comb ? (TEL01_PRECO[$comb] ?? null) : null;
    $rsKm = ($kml && $preco) ? round($preco / $kml, 4) : null;
    $origem = 'referencia';
    $c = $cons[$placa] ?? null;
    if ($c && $c['rs_km'] !== null) {
        $comb = $c['combustivel_preco'] ?: $comb;
        $kml = $c['kml'];
        $preco = $c['preco'];
        $rsKm = $c['rs_km'];
        $origem = $c['kml_origem'] ?: 'referencia';
    }
    return [
        'placa' => tel01PlacaTraco($placa),
        'nome' => $v[0] ?? ($c['apelido'] ?? tel01PlacaTraco($placa)),
        'uso' => $v[1] ?? ($c && in_array($c['uso'] ?? '', ['APOIO', 'DIRETORIA', 'COBRANCA'], true) ? 'apoio' : 'atendimento'),
        'combustivel' => $comb,
        'kml' => $kml,
        'kml_origem' => $origem,
        'preco_litro' => $preco,
        'rs_km_extra' => $c['rs_km_extra'] ?? 0,
        'rs_km' => $rsKm,
    ];
}

/** Painel do período: percorre as posições de cada placa uma vez e soma tudo. */
function tel01Resumo(PDO $pdo, string $de, string $ate): array
{
    $ini = $de . ' 00:00:00';
    $fim = $ate . ' 23:59:59';
    $zero = fn() => ['remocao' => 0.0, 'para_velorio' => 0.0, 'para_sepultamento' => 0.0, 'fora' => 0.0];

    // Etapas dos atendimentos que tocam o período
    $st = $pdo->prepare('SELECT id, sepultamento_id, tipo, agente, falecido, placa, veiculo_nome, inicio_ts, fim_ts
                         FROM telemetria WHERE inicio_ts IS NOT NULL AND fim_ts IS NOT NULL
                           AND fim_ts >= :ini AND inicio_ts <= :fim ORDER BY inicio_ts');
    $st->execute([':ini' => $ini, ':fim' => $fim]);
    $etapas = [];
    $janelasPorPlaca = [];
    $linhasEt = $st->fetchAll();
    // 02/12/2026: etapas do histórico de fases que o celular não gravou (mesmo atendimento e tipo, horários que se cruzam)
    foreach (tel01EtapasHistorico($pdo, $ini, $fim) as $hx) {
        $dup = false;
        foreach ($linhasEt as $r) {
            if ((int) $r['sepultamento_id'] === $hx['sepultamento_id'] && $r['tipo'] === $hx['tipo']
                && strtotime($r['fim_ts']) >= strtotime($hx['inicio_ts']) - 600 && strtotime($r['inicio_ts']) <= strtotime($hx['fim_ts']) + 600) {
                $dup = true;
                break;
            }
        }
        if (!$dup) {
            $linhasEt[] = $hx;
        }
    }
    foreach ($linhasEt as $r) {
        if (!in_array($r['tipo'], TEL01_ETAPAS, true)) {
            continue;
        }
        $id = (int) $r['id'];
        $placa = tel01PlacaDaEtapa($pdo, (string) ($r['placa'] ?? ''), (string) ($r['veiculo_nome'] ?? ''), (string) $r['inicio_ts'], (string) $r['fim_ts']);
        $etapas[$id] = [
            'id' => $id, 'sepultamento_id' => (int) $r['sepultamento_id'], 'tipo' => $r['tipo'],
            'agente' => tel01Nome((string) $r['agente']), 'falecido' => tel01Nome((string) $r['falecido']),
            'placa' => $placa, 'veiculo_nome' => (string) $r['veiculo_nome'],
            'inicio' => $r['inicio_ts'], 'fim' => $r['fim_ts'],
            'a' => strtotime($r['inicio_ts']), 'b' => strtotime($r['fim_ts']),
            'km' => 0.0, 'mot' => [], 'mov_seg' => 0, 'vmax' => 0,
            'motivo' => $r['motivo'] ?? null, 'origem_etapa' => $r['origem_etapa'] ?? 'app',
        ];
        if ($placa !== '') {
            $janelasPorPlaca[$placa][] = $id;
        }
    }
    foreach ($janelasPorPlaca as &$jl) {
        usort($jl, fn($x, $y) => $etapas[$x]['a'] <=> $etapas[$y]['a']);
    }
    unset($jl);

    $cons = tel01Consumo($pdo);
    $placas = $pdo->prepare('SELECT DISTINCT placa FROM tel_posicao WHERE dh BETWEEN :ini AND :fim');
    $placas->execute([':ini' => $ini, ':fim' => $fim]);
    $listaPlacas = array_unique(array_merge(array_keys(tel01Frota($pdo)), array_column($placas->fetchAll(), 'placa')));

    $veic = [];
    $mot = [];
    $exc = [];
    $stP = $pdo->prepare('SELECT dh, lat, lng, vel, ign, gps, hod, motorista, local FROM tel_posicao
                          WHERE placa = :p AND dh BETWEEN :ini AND :fim ORDER BY dh');

    foreach ($listaPlacas as $placa) {
        $info = tel01Veiculo($placa, $cons);
        $v = $info + ['km' => $zero(), 'parado_seg' => 0, 'posicoes' => 0];
        $jan = $janelasPorPlaca[$placa] ?? [];
        $ji = 0;
        $stP->execute([':p' => $placa, ':ini' => $ini, ':fim' => $fim]);
        $ant = null;
        $ep = null;
        $viagemPendente = false;
        while ($p = $stP->fetch()) {
            $v['posicoes']++;
            $t = strtotime($p['dh']);
            $nomeMot = tel01Nome((string) ($p['motorista'] ?? ''));
            if ($nomeMot === '') {
                $nomeMot = 'Sem cartão';
            }
            $vel = $p['vel'] !== null ? (int) $p['vel'] : null;

            // etapa que contém este instante
            while ($ji < count($jan) && $etapas[$jan[$ji]]['b'] < $t) {
                $ji++;
            }
            $etapaId = null;
            for ($k = $ji; $k < count($jan) && $etapas[$jan[$k]]['a'] <= $t; $k++) {
                if ($etapas[$jan[$k]]['b'] >= $t) {
                    $etapaId = $jan[$k];
                    break;
                }
            }
            $cat = $etapaId ? $etapas[$etapaId]['tipo'] : 'fora';

            if ($ant) {
                $dt = max(1, $t - $ant['t']);
                $lim = $dt / 3600 * 200 + 0.5; // nada acima de 200 km/h
                $d = null;
                if ($p['hod'] !== null && $ant['hod'] !== null && (int) $p['hod'] > 0 && (int) $ant['hod'] > 0) {
                    $d = ((int) $p['hod'] - (int) $ant['hod']) / 1000;
                    if ($d < 0 || $d > $lim) {
                        $d = null;
                    }
                }
                if ($d === null && $p['lat'] !== null && $ant['lat'] !== null && (int) ($p['gps'] ?? 1) !== 0 && (int) ($ant['gps'] ?? 1) !== 0) {
                    $d = tel01Hav((float) $ant['lat'], (float) $ant['lng'], (float) $p['lat'], (float) $p['lng']);
                    if ($d > $lim || $d < 0.02) {
                        $d = 0.0; // salto de GPS ou parado
                    }
                }
                $d = (float) ($d ?? 0);
                if ($d > 0) {
                    $v['km'][$cat] += $d;
                    if (!isset($mot[$nomeMot])) {
                        $mot[$nomeMot] = ['nome' => $nomeMot, 'km' => $zero(), 'viagens' => 0, 'vmax' => 0, 'excessos' => 0, 'excessos_vermelho' => 0, 'veiculos' => []];
                    }
                    $mot[$nomeMot]['km'][$cat] += $d;
                    $mv = &$mot[$nomeMot]['veiculos'][$placa];
                    if (!$mv) {
                        $mv = ['placa' => $info['placa'], 'nome' => $info['nome'], 'viagens' => 0, 'km' => 0.0, 'km_atendimento' => 0.0];
                    }
                    $mv['km'] += $d;
                    if ($cat !== 'fora') {
                        $mv['km_atendimento'] += $d;
                    }
                    unset($mv);
                    if ($etapaId) {
                        $etapas[$etapaId]['km'] += $d;
                        $etapas[$etapaId]['mot'][$nomeMot] = ($etapas[$etapaId]['mot'][$nomeMot] ?? 0) + $d;
                    }
                }
                // 01/12/2026: tempo em movimento dentro da etapa (dois pontos seguidos na mesma etapa, andando)
                if ($etapaId && ($ant['etapa'] ?? null) === $etapaId && $dt <= 900 && ($d >= 0.03 || ($vel ?? 0) > 3 || ($ant['vel'] ?? 0) > 3)) {
                    $etapas[$etapaId]['mov_seg'] += $dt;
                }
                // motor ligado parado
                if ((int) $ant['ign'] === 1 && ($ant['vel'] ?? 0) <= 2 && ($vel ?? 0) <= 2 && $dt <= 900) {
                    $v['parado_seg'] += $dt;
                }
                // viagem nova: ignição desligada → ligada; conta para o primeiro cartão lido na viagem
                if ((int) $ant['ign'] !== 1 && (int) $p['ign'] === 1) {
                    $viagemPendente = true;
                }
                if ($viagemPendente && ((int) $p['ign'] !== 1 || $nomeMot !== 'Sem cartão')) {
                    $viagemPendente = false;
                    if (!isset($mot[$nomeMot])) {
                        $mot[$nomeMot] = ['nome' => $nomeMot, 'km' => $zero(), 'viagens' => 0, 'vmax' => 0, 'excessos' => 0, 'excessos_vermelho' => 0, 'veiculos' => []];
                    }
                    $mot[$nomeMot]['viagens']++;
                    if (!isset($mot[$nomeMot]['veiculos'][$placa])) {
                        $mot[$nomeMot]['veiculos'][$placa] = ['placa' => $info['placa'], 'nome' => $info['nome'], 'viagens' => 0, 'km' => 0.0, 'km_atendimento' => 0.0];
                    }
                    $mot[$nomeMot]['veiculos'][$placa]['viagens']++;
                }
            }

            if ($etapaId && $vel !== null && $vel <= 200 && $vel > $etapas[$etapaId]['vmax']) {
                $etapas[$etapaId]['vmax'] = $vel;
            }
            if ($vel !== null && $vel <= 200 && isset($mot[$nomeMot]) && $vel > $mot[$nomeMot]['vmax']) {
                $mot[$nomeMot]['vmax'] = $vel;
            }

            // excesso de velocidade: passagens seguidas acima do limite (intervalo até 5 min)
            if ($vel !== null && $vel >= TEL01_LIMITE_VEL && $vel <= 200) {
                if ($ep && ($t - $ep['t_fim']) <= 300) {
                    $ep['t_fim'] = $t;
                    $ep['fim'] = $p['dh'];
                    if ($vel > $ep['vmax']) {
                        $ep['vmax'] = $vel;
                        $ep['local'] = (string) $p['local'];
                        $ep['lat'] = $p['lat'] !== null ? (float) $p['lat'] : null;
                        $ep['lng'] = $p['lng'] !== null ? (float) $p['lng'] : null;
                    }
                } else {
                    if ($ep) {
                        $exc[] = $ep;
                    }
                    $ep = ['placa' => $info['placa'], 'veiculo' => $info['nome'], 'motorista' => $nomeMot, 'inicio' => $p['dh'], 'fim' => $p['dh'],
                        't_ini' => $t, 't_fim' => $t, 'vmax' => $vel, 'local' => (string) $p['local'],
                        'lat' => $p['lat'] !== null ? (float) $p['lat'] : null, 'lng' => $p['lng'] !== null ? (float) $p['lng'] : null,
                        'etapa_id' => $etapaId];
                }
            }

            $ant = ['t' => $t, 'lat' => $p['lat'], 'lng' => $p['lng'], 'hod' => $p['hod'], 'ign' => $p['ign'], 'gps' => $p['gps'], 'vel' => $vel, 'etapa' => $etapaId];
        }
        if ($ep) {
            $exc[] = $ep;
        }
        $v['km_total'] = array_sum($v['km']);
        $veic[$placa] = $v;
    }

    // último sinal (fora do período também)
    foreach ($pdo->query('SELECT placa, MAX(dh) AS ult FROM tel_posicao GROUP BY placa') as $r) {
        if (isset($veic[$r['placa']])) {
            $veic[$r['placa']]['ultimo_sinal'] = $r['ult'];
        }
    }

    // custos e totais
    $tot = ['km' => 0.0, 'km_atendimento' => 0.0, 'km_fora' => 0.0, 'custo' => 0.0, 'custo_atendimento' => 0.0, 'custo_fora' => 0.0, 'km_cartao' => 0.0];
    $saidaVeic = [];
    foreach ($veic as $placa => $v) {
        $at = $v['km']['remocao'] + $v['km']['para_velorio'] + $v['km']['para_sepultamento'];
        $rk = (float) ($v['rs_km'] ?? 0);
        $v['km'] = array_map(fn($x) => round($x, 1), $v['km']);
        $v['km_total'] = round($v['km_total'], 1);
        $v['km_atendimento'] = round($at, 1);
        $v['custo_atendimento'] = round($at * $rk, 2);
        $v['custo_fora'] = round($v['km']['fora'] * $rk, 2);
        $v['ultimo_sinal'] = $v['ultimo_sinal'] ?? null;
        $tot['km'] += $v['km_total'];
        $tot['km_atendimento'] += $at;
        $tot['km_fora'] += $v['km']['fora'];
        $tot['custo_atendimento'] += $v['custo_atendimento'];
        $tot['custo_fora'] += $v['custo_fora'];
        $saidaVeic[] = $v;
    }
    usort($saidaVeic, fn($a, $b) => $b['km_total'] <=> $a['km_total']);
    $tot['custo'] = $tot['custo_atendimento'] + $tot['custo_fora'];

    $saidaMot = [];
    foreach ($mot as $m) {
        $m['km'] = array_map(fn($x) => round($x, 1), $m['km']);
        $m['km_total'] = round(array_sum($m['km']), 1);
        $m['km_atendimento'] = round($m['km']['remocao'] + $m['km']['para_velorio'] + $m['km']['para_sepultamento'], 1);
        $vs = array_values(array_map(function ($x) {
            $x['km'] = round($x['km'], 1);
            $x['km_atendimento'] = round($x['km_atendimento'], 1);
            return $x;
        }, $m['veiculos']));
        usort($vs, fn($a, $b) => $b['km'] <=> $a['km']);
        $m['veiculos'] = $vs;
        if ($m['nome'] !== 'Sem cartão') {
            $tot['km_cartao'] += $m['km_total'];
        }
        if ($m['km_total'] > 0 || $m['viagens'] > 0) {
            $saidaMot[] = $m;
        }
    }

    // excessos: etapa/atendimento e contagem por motorista
    $saidaExc = [];
    foreach ($exc as $e) {
        $et = $e['etapa_id'] ? ($etapas[$e['etapa_id']] ?? null) : null;
        foreach ($saidaMot as &$m) {
            if ($m['nome'] === $e['motorista']) {
                $m['excessos']++;
                if ($e['vmax'] >= TEL01_LIMITE_VERMELHO) {
                    $m['excessos_vermelho']++;
                }
            }
        }
        unset($m);
        $saidaExc[] = [
            'placa' => $e['placa'], 'veiculo' => $e['veiculo'], 'motorista' => $e['motorista'],
            'inicio' => $e['inicio'], 'fim' => $e['fim'], 'duracao_seg' => max(0, $e['t_fim'] - $e['t_ini']),
            'vmax' => $e['vmax'], 'local' => $e['local'], 'lat' => $e['lat'], 'lng' => $e['lng'],
            'sepultamento_id' => $et ? $et['sepultamento_id'] : null, 'falecido' => $et ? $et['falecido'] : null,
            'etapa' => $et ? $et['tipo'] : null,
        ];
    }
    usort($saidaExc, fn($a, $b) => strcmp($b['inicio'], $a['inicio']));
    usort($saidaMot, fn($a, $b) => $b['km_total'] <=> $a['km_total']);

    // atendimentos (agrupa as etapas)
    $atend = [];
    foreach ($etapas as $e) {
        $sid = $e['sepultamento_id'];
        if (!$sid) {
            continue;
        }
        if (!isset($atend[$sid])) {
            $atend[$sid] = ['sepultamento_id' => $sid, 'falecido' => $e['falecido'], 'inicio' => $e['inicio'], 'fim' => $e['fim'], 'etapas' => [], 'lista' => [],
                'km_total' => 0.0, 'duracao_seg' => 0, 'mov_seg' => 0, 'parado_seg' => 0, 'vmax' => 0, 'custo' => 0.0, 'telemetria_ids' => []];
        }
        $a = &$atend[$sid];
        if ($e['inicio'] < $a['inicio']) {
            $a['inicio'] = $e['inicio'];
        }
        if ($e['fim'] > $a['fim']) {
            $a['fim'] = $e['fim'];
        }
        if ($a['falecido'] === '' && $e['falecido'] !== '') {
            $a['falecido'] = $e['falecido'];
        }
        arsort($e['mot']);
        $info = $e['placa'] !== '' ? tel01Veiculo($e['placa'], $cons) : null;
        $dur = max(0, $e['b'] - $e['a']);
        $custo = $info && $info['rs_km'] ? $e['km'] * $info['rs_km'] : 0;
        $tp = $e['tipo'];
        if (!isset($a['etapas'][$tp])) {
            $a['etapas'][$tp] = ['km' => 0.0, 'duracao_seg' => 0, 'veiculo' => null, 'placa' => null, 'motorista' => null, 'agente' => $e['agente'], 'sem_rastreador' => false];
        }
        $a['etapas'][$tp]['km'] = round($a['etapas'][$tp]['km'] + $e['km'], 1);
        $a['etapas'][$tp]['duracao_seg'] += $dur;
        $a['etapas'][$tp]['veiculo'] = $info ? $info['nome'] : ($e['veiculo_nome'] ?: 'Outra empresa');
        $a['etapas'][$tp]['placa'] = $info ? $info['placa'] : null;
        $a['etapas'][$tp]['motorista'] = $e['mot'] ? (string) array_key_first($e['mot']) : null;
        $a['etapas'][$tp]['sem_rastreador'] = $info === null;
        // 01/12/2026: cada etapa separada (lista do atendimento), com tempo em movimento e parado
        $mov = $info ? min($dur, (int) $e['mov_seg']) : 0;
        $a['lista'][] = [
            'id' => $e['id'], 'tipo' => $tp, 'inicio' => $e['inicio'], 'fim' => $e['fim'], 'km' => round($e['km'], 1),
            'duracao_seg' => $dur, 'mov_seg' => $mov, 'parado_seg' => $info ? $dur - $mov : null, 'vmax' => $e['vmax'] ?: null,
            'veiculo' => $info ? $info['nome'] : ($e['veiculo_nome'] ?: 'Outra empresa'), 'placa' => $info ? $info['placa'] : null,
            'motorista' => $e['mot'] ? (string) array_key_first($e['mot']) : null, 'agente' => $e['agente'],
            'sem_rastreador' => $info === null, 'custo' => round($custo, 2),
            'motivo' => $info === null ? ($e['motivo'] ?? tel01MotivoSemPlaca((string) $e['veiculo_nome'], $e['inicio'], $e['fim'])) : null,
            'origem' => $e['origem_etapa'],
        ];
        $a['mov_seg'] += $mov;
        $a['parado_seg'] += $info ? $dur - $mov : 0;
        $a['vmax'] = max($a['vmax'], (int) $e['vmax']);
        $a['km_total'] = round($a['km_total'] + $e['km'], 1);
        $a['duracao_seg'] += $dur;
        $a['custo'] = round($a['custo'] + $custo, 2);
        $a['telemetria_ids'][] = $e['id'];
        unset($a);
    }
    foreach ($atend as &$a) {
        usort($a['lista'], fn($x, $y) => strcmp($x['inicio'], $y['inicio']));
    }
    unset($a);
    $saidaAt = array_values($atend);
    usort($saidaAt, fn($a, $b) => strcmp($b['inicio'], $a['inicio']));

    $ultSync = $pdo->query('SELECT MAX(dh) FROM tel_posicao')->fetchColumn() ?: null;
    $avisos = [];
    if (!$ultSync) {
        $avisos[] = 'A busca automática ainda não trouxe posições da iTrack.';
    } elseif ($ultSync < $fim && strtotime($ultSync) < time() - 3 * 3600) {
        $avisos[] = 'A última posição recebida é de ' . date('d/m/Y H:i', strtotime($ultSync)) . '.';
    }
    $precos = TEL01_PRECO;
    $deCupons = false;
    if ($cons && function_exists('fabPrecos')) {
        foreach (fabPrecos($pdo) as $k => $x) {
            $precos[$k] = $x['preco'];
            $deCupons = $deCupons || $x['origem'] === 'abastecimentos';
        }
    }
    $fmt = fn($x) => number_format((float) $x, 2, ',', '.');
    $avisos[] = ($deCupons ? 'Preço do litro pela média dos abastecimentos dos últimos 15 dias' : 'Preço do litro de referência (sem abastecimentos nos últimos 15 dias)')
        . ': gasolina R$ ' . $fmt($precos['gasolina']) . ', etanol R$ ' . $fmt($precos['etanol']) . ', diesel R$ ' . $fmt($precos['diesel']) . '.';

    return [
        'periodo' => ['de' => $de, 'ate' => $ate],
        'limite_vel' => TEL01_LIMITE_VEL,
        'limite_vermelho' => TEL01_LIMITE_VERMELHO,
        'ultima_posicao' => $ultSync,
        'precos' => $precos,
        'totais' => array_map(fn($x) => round($x, 2), $tot),
        'veiculos' => $saidaVeic,
        'motoristas' => $saidaMot,
        'excessos' => $saidaExc,
        'atendimentos' => $saidaAt,
        'avisos' => $avisos,
    ];
}

/** Tira pontos sem GPS válido e saltos impossíveis (mais de 200 km/h entre dois pontos). */
function tel01LimparPontos(array $pts): array
{
    $out = [];
    foreach ($pts as $p) {
        if (!is_finite($p['lat']) || !is_finite($p['lng']) || (abs($p['lat']) < 0.5 && abs($p['lng']) < 0.5)) {
            continue;
        }
        if ($out) {
            $a = $out[count($out) - 1];
            $d = tel01Hav($a['lat'], $a['lng'], $p['lat'], $p['lng']);
            $dt = ($a['t'] && $p['t']) ? max(1, $p['t'] - $a['t']) : null;
            if (($dt !== null && $d / ($dt / 3600) > 200 && $d > 0.5) || ($dt === null && $d > 50)) {
                continue;
            }
        }
        $out[] = $p;
    }
    return $out;
}

/** Trajeto de cada etapa da tabela telemetria. */
function tel01Rota(PDO $pdo, array $ids): array
{
    $ids = array_values(array_unique(array_filter(array_map('intval', $ids))));
    if (!$ids) {
        return [];
    }
    $ids = array_slice($ids, 0, 10);
    // 02/12/2026: id negativo = etapa montada pelo histórico de fases
    $pos = array_values(array_filter($ids, fn($i) => $i > 0));
    $neg = array_values(array_filter($ids, fn($i) => $i < 0));
    $linhas = [];
    if ($pos) {
        $st = $pdo->prepare('SELECT id, sepultamento_id, tipo, agente, falecido, placa, veiculo_nome, inicio_ts, fim_ts, pontos_json, distancia_km
                             FROM telemetria WHERE id IN (' . implode(',', array_fill(0, count($pos), '?')) . ')');
        $st->execute($pos);
        $linhas = $st->fetchAll();
    }
    if ($neg) {
        $seps = array_map(fn($i) => intdiv(-$i, 10), $neg);
        foreach (tel01EtapasHistorico($pdo, '', '', $seps) as $hx) {
            if (in_array($hx['id'], $neg, true)) {
                $linhas[] = $hx;
            }
        }
    }
    usort($linhas, fn($x, $y) => strcmp((string) $x['inicio_ts'], (string) $y['inicio_ts']));
    $stP = $pdo->prepare('SELECT dh, lat, lng, vel, gps, hod, motorista FROM tel_posicao WHERE placa = :p AND dh BETWEEN :ini AND :fim ORDER BY dh');
    $cons = tel01Consumo($pdo);
    $out = [];
    foreach ($linhas as $r) {
        $placa = tel01PlacaDaEtapa($pdo, (string) ($r['placa'] ?? ''), (string) ($r['veiculo_nome'] ?? ''), (string) $r['inicio_ts'], (string) $r['fim_ts']);
        $pts = [];
        $origem = 'sem_dados';
        $km = null;
        $movSeg = 0;
        $mots = [];
        if ($placa !== '' && $r['inicio_ts'] && $r['fim_ts']) {
            $stP->execute([':p' => $placa, ':ini' => $r['inicio_ts'], ':fim' => $r['fim_ts']]);
            $hIni = null;
            $hFim = null;
            $antP = null;
            foreach ($stP->fetchAll() as $p) {
                // 01/12/2026: motorista (cartão lido no horário) e tempo em movimento para a velocidade média
                $nm = tel01Nome((string) ($p['motorista'] ?? ''));
                if ($nm !== '') {
                    $mots[$nm] = ($mots[$nm] ?? 0) + 1;
                }
                $tP = strtotime($p['dh']);
                if ($antP && ($tP - $antP['t']) <= 900 && ((int) ($p['vel'] ?? 0) > 3 || (int) ($antP['vel'] ?? 0) > 3)) {
                    $movSeg += $tP - $antP['t'];
                }
                $antP = ['t' => $tP, 'vel' => $p['vel']];
                if ($p['hod'] !== null && (int) $p['hod'] > 0) {
                    $hIni = $hIni ?? (int) $p['hod'];
                    $hFim = (int) $p['hod'];
                }
                if ($p['lat'] === null || $p['lng'] === null || (int) ($p['gps'] ?? 1) === 0) {
                    continue;
                }
                $pts[] = ['lat' => (float) $p['lat'], 'lng' => (float) $p['lng'], 't' => strtotime($p['dh']), 'v' => $p['vel'] !== null ? (int) $p['vel'] : null];
            }
            if ($pts) {
                $origem = 'rastreador';
            }
            if ($hIni !== null && $hFim !== null && $hFim >= $hIni) {
                $km = round(($hFim - $hIni) / 1000, 1);
            }
        }
        if (!$pts && $r['pontos_json']) {
            foreach ((array) json_decode((string) $r['pontos_json'], true) as $p) {
                $lat = $p['lat'] ?? $p['latitude'] ?? null;
                $lng = $p['lng'] ?? $p['longitude'] ?? null;
                if (!is_numeric($lat) || !is_numeric($lng)) {
                    continue;
                }
                $t = isset($p['t']) && is_numeric($p['t']) ? (int) $p['t'] : null;
                if ($t && $t > 1000000000000) {
                    $t = (int) round($t / 1000);
                }
                $pts[] = ['lat' => (float) $lat, 'lng' => (float) $lng, 't' => $t, 'v' => isset($p['v']) && is_numeric($p['v']) ? (int) round((float) $p['v']) : null];
            }
            usort($pts, fn($a, $b) => ($a['t'] ?? 0) <=> ($b['t'] ?? 0));
            if ($pts) {
                $origem = 'gravado';
            }
        }
        $pts = tel01LimparPontos($pts);
        if ($km === null && $r['distancia_km'] !== null) {
            $km = round((float) $r['distancia_km'], 1);
        }
        $vmax = 0;
        foreach ($pts as $p) {
            $vmax = max($vmax, (int) ($p['v'] ?? 0));
        }
        $info = $placa !== '' ? tel01Veiculo($placa, $cons) : null;
        arsort($mots);
        $vmed = ($km !== null && $movSeg >= 60) ? (int) round($km / ($movSeg / 3600)) : null;
        $out[] = [
            'id' => (int) $r['id'], 'sepultamento_id' => (int) $r['sepultamento_id'], 'tipo' => $r['tipo'],
            'falecido' => tel01Nome((string) $r['falecido']), 'agente' => tel01Nome((string) $r['agente']),
            'veiculo' => $info ? $info['nome'] : ((string) $r['veiculo_nome'] ?: 'Outra empresa'), 'placa' => $info ? $info['placa'] : null,
            'inicio' => $r['inicio_ts'], 'fim' => $r['fim_ts'], 'km' => $km, 'vmax' => $vmax ?: null, 'origem' => $origem, 'pontos' => $pts,
            'motorista' => $mots ? (string) array_key_first($mots) : null, 'vmed' => $vmed, 'mov_seg' => $movSeg,
            'motivo' => $info === null ? ($r['motivo'] ?? tel01MotivoSemPlaca((string) $r['veiculo_nome'], $r['inicio_ts'], $r['fim_ts'])) : null,
        ];
    }
    return $out;
}

// ---------------------------------------------------------------- linha de comando (cron)

if (PHP_SAPI === 'cli') {
    $cfg = @include '/home2/pla48587/pai-chaves.php';
    if (!is_array($cfg)) {
        fwrite(STDERR, "pai-chaves.php indisponível\n");
        exit(1);
    }
    $pdo = new PDO(
        'mysql:host=' . trim((string) ($cfg['db_host'] ?? 'localhost')) . ';dbname=' . trim((string) ($cfg['db_name'] ?? '')) . ';charset=utf8mb4',
        trim((string) ($cfg['db_user'] ?? '')),
        (string) ($cfg['db_password'] ?? $cfg['db_pass'] ?? ''),
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false]
    );
    $pdo->exec("SET time_zone = '-03:00'");
    $cmd = $argv[1] ?? '';
    if ($cmd !== 'sincronizar') {
        fwrite(STDERR, "uso: php telemetria_01.php sincronizar\n");
        exit(1);
    }
    try {
        $r = tel01Sincronizar($pdo, 20, 1500);
        echo date('Y-m-d H:i:s') . ' telemetria_01: ' . json_encode($r, JSON_UNESCAPED_UNICODE) . "\n";
        exit(0);
    } catch (Throwable $e) {
        fwrite(STDERR, date('Y-m-d H:i:s') . ' telemetria_01 erro: ' . $e->getMessage() . "\n");
        exit(1);
    }
}

// ---------------------------------------------------------------- web

// 01/12/2026: a lista de veículos também serve à etapa do atendimento (Acompanhamento); o resto exige a chave telemetria
define('FIN_BASE_PAGINAS', ['telemetria', 'acompanhamento', 'atendimento']);
define('FIN_BASE_SO_FUNCOES', true);
require_once __DIR__ . '/fin_base.php';

$pdo = finPdo();
$acao = (string) ($_GET['action'] ?? '');

if ($acao === 'veiculos' && $metodo === 'GET') {
    try {
        // veículos que vão para atendimento (funerário e ambulância), com ou sem rastreador
        $rs = $pdo->query("SELECT modelo, placa, uso, rastreador FROM fin_veiculo
                           WHERE ativo = 1 AND CHAR_LENGTH(placa) = 7 AND (uso IS NULL OR uso IN ('FUNERARIO', 'AMBULANCIA'))
                           ORDER BY modelo, placa");
        $out = [];
        foreach ($rs->fetchAll() as $r) {
            $nome = preg_replace('/[^A-Z0-9 ]/', '', tel01SemAcento(trim((string) $r['modelo'])));
            $out[] = ['nome' => trim(explode(' ', $nome)[0] ?? '') ?: 'VEICULO', 'placa' => strtoupper((string) $r['placa']), 'uso' => $r['uso']];
        }
        finResp(false, 'ok', $out);
    } catch (Throwable $e) {
        error_log('[telemetria_01] veiculos: ' . $e->getMessage());
        finResp(true, 'Falha ao ler os veículos.', null, 500);
    }
}

if (!finTemPagina('telemetria')) {
    finResp(true, 'Você não tem acesso a esta tela. Peça à Gestão para liberar em Permissões.', null, 403);
}

tel01Frota($pdo);

try {
    if ($acao === 'resumo' && $metodo === 'GET') {
        $de = (string) ($_GET['de'] ?? '');
        $ate = (string) ($_GET['ate'] ?? '');
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $de) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $ate) || $de > $ate) {
            finResp(true, 'Informe o período (de e até).', null, 400);
        }
        if ((strtotime($ate) - strtotime($de)) > 92 * 86400) {
            finResp(true, 'Escolha um período de até 3 meses.', null, 400);
        }
        set_time_limit(120);
        finResp(false, 'ok', tel01Resumo($pdo, $de, $ate));
    }

    if ($acao === 'sincronizar' && $metodo === 'POST') {
        set_time_limit(90);
        finResp(false, 'ok', tel01Sincronizar($pdo, 4, 40));
    }

    if ($acao === 'rota' && $metodo === 'GET') {
        finResp(false, 'ok', tel01Rota($pdo, explode(',', (string) ($_GET['ids'] ?? ''))));
    }

    finResp(true, 'Ação inválida.', null, 400);
} catch (Throwable $e) {
    error_log('[telemetria_01] ' . $e->getMessage());
    finResp(true, 'Falha na telemetria: ' . $e->getMessage(), null, 500);
}
