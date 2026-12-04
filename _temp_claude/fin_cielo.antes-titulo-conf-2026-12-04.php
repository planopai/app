<?php
/**
 * fin_cielo.php — Financeiro · etapa 3: cartões a receber e conferência com a Cielo.                         12/11/2026
 * Usa as funções do fin_base.php (mesmo login, CORS e regras; por enquanto só a Gestão) e a biblioteca fin_receber_origens.php.
 *
 * Cartão a receber (fin_cartao_receber) = o equivalente à REC da Unymos: nasce na baixa em cartão (contas a receber, Tesouraria,
 * cartão passado na OS e pedidos do site), uma linha por parcela, já com a taxa cadastrada. A conferência tem 2 etapas:
 *   1) venda × arquivo de vendas da Cielo, pelo NSU (sem NSU: mesma máquina, mesmo dia e mesmo valor) → CONFERIDO ou DIVERGENTE;
 *   2) depósito diário da Cielo no Banco do Brasil (extrato) quita o lote do dia → DEPOSITADO.
 *
 * GET  ?action=cartoes&sit=pendentes|a_conferir|conferido|divergente|depositado|cancelado|todos&canal=&td=venda|previsao&de=&ate=&pagina=&pp=
 * GET  ?action=conferencia&de=&ate=           → vendas (Cielo × sistema), depósitos por dia (previsto × extrato do BB) e taxas
 * GET  ?action=taxas                           → taxas cadastradas
 * POST ?action=importar     multipart: arquivo (CSV de vendas exportado do site da Cielo, ou o TXT CIELO03 do Extrato Eletrônico; ignora as não aprovadas)
 * POST ?action=casar                           → casa de novo as vendas da Cielo com os cartões a receber
 * POST ?action=ligar        { cartao_ids: [..], cielo_venda_id }   casa à mão
 * POST ?action=depositar    { data, extrato_id? }    marca como depositado o lote com previsão nessa data (e concilia a linha do extrato)
 * POST ?action=taxa         { id?, canal, bandeira, modalidade, pct, prazo_dias, ativo }
 *
 * O arquivo da Cielo não traz número de cartão nem nome do portador. Nada é apagado; tudo vai para o fin_log.
 */
define('FIN_BASE_SO_FUNCOES', true);
define('FIN_BASE_PAGINAS', ['contas-receber-gestao']); // 17/11/2026: uma chave por tela: cartões e Cielo são da parte de gestão do contas a receber
require_once __DIR__ . '/fin_base.php';
require_once __DIR__ . '/fin_receber_origens.php';

require_once __DIR__ . '/fin_cielo_lib.php'; // 04/12/2026: funções da Cielo num arquivo só (a rotina diária usa as mesmas)

$action = (string) ($_GET['action'] ?? '');

try {
    $pdo = finPdo();
    if (!froPronto($pdo) || !froTabela($pdo, 'fin_cielo_venda')) {
        finResp(true, 'Falta rodar o SQL da etapa 3 do financeiro (contas a receber).', null, 503);
    }
    $hoje = date('Y-m-d');

    if ($metodo === 'GET') {
        if ($action === 'cartoes') {
            froSincronizar($pdo, $euId);
            $w = ['1 = 1'];
            $p = [];
            $sit = (string) ($_GET['sit'] ?? 'pendentes');
            $map = ['a_conferir' => 'A_CONFERIR', 'conferido' => 'CONFERIDO', 'divergente' => 'DIVERGENTE', 'depositado' => 'DEPOSITADO', 'cancelado' => 'CANCELADO'];
            if (isset($map[$sit])) { $w[] = 'c.situacao = ?'; $p[] = $map[$sit]; }
            elseif ($sit !== 'todos') { $w[] = "c.situacao IN ('A_CONFERIR','CONFERIDO','DIVERGENTE')"; }
            $canal = (string) ($_GET['canal'] ?? '');
            if (isset(FC_CANAL_NOME[$canal])) { $w[] = 'c.canal = ?'; $p[] = $canal; }
            $col = ($_GET['td'] ?? '') === 'previsao' ? 'c.previsao' : 'c.data_venda';
            if ($de = finData($_GET['de'] ?? null, 'Data inicial', false)) { $w[] = "{$col} >= ?"; $p[] = $de; }
            if ($ate = finData($_GET['ate'] ?? null, 'Data final', false)) { $w[] = "{$col} <= ?"; $p[] = $ate; }
            $q = trim((string) ($_GET['busca'] ?? ''));
            if ($q !== '') { $w[] = '(c.nsu = ? OR c.autorizacao = ?)'; $p[] = froNsu($q) ?: $q; $p[] = $q; }
            $where = implode(' AND ', $w);
            $st = $pdo->prepare("SELECT COUNT(*) n, COALESCE(SUM(c.bruto), 0) b, COALESCE(SUM(c.taxa), 0) t, COALESCE(SUM(COALESCE(c.liquido, c.bruto)), 0) l FROM fin_cartao_receber c WHERE {$where}");
            $st->execute($p);
            $tot = $st->fetch();
            $pp = max(10, min(500, (int) ($_GET['pp'] ?? 100)));
            $pag = max(0, (int) ($_GET['pagina'] ?? 0));
            $st = $pdo->prepare("SELECT c.*, t.descricao AS titulo, t.origem FROM fin_cartao_receber c LEFT JOIN fin_titulo t ON t.id = c.titulo_id
                                  WHERE {$where} ORDER BY c.previsao, c.data_venda, c.id LIMIT {$pp} OFFSET " . ($pag * $pp));
            $st->execute($p);
            $linhas = array_map(fn($c) => ['id' => (int) $c['id'], 'titulo_id' => $c['titulo_id'] !== null ? (int) $c['titulo_id'] : null, 'titulo' => $c['titulo'],
                'canal' => $c['canal'], 'canal_nome' => FC_CANAL_NOME[$c['canal']] ?? $c['canal'], 'nsu' => $c['nsu'], 'autorizacao' => $c['autorizacao'], 'bandeira' => $c['bandeira'],
                'modalidade' => $c['modalidade'], 'parcela' => $c['parcela_num'] . '/' . $c['parcela_total'], 'data_venda' => $c['data_venda'], 'previsao' => $c['previsao'],
                'bruto' => (float) $c['bruto'], 'taxa' => $c['taxa'] !== null ? (float) $c['taxa'] : null, 'liquido' => $c['liquido'] !== null ? (float) $c['liquido'] : null,
                'situacao' => $c['situacao'], 'cielo_venda_id' => $c['cielo_venda_id'] !== null ? (int) $c['cielo_venda_id'] : null], $st->fetchAll());
            // agenda: o que a Cielo deve depositar nos próximos dias
            $ag = $pdo->query("SELECT previsao, COUNT(*) n, SUM(COALESCE(liquido, bruto)) v FROM fin_cartao_receber
                                WHERE situacao IN ('A_CONFERIR','CONFERIDO','DIVERGENTE') AND previsao IS NOT NULL GROUP BY previsao ORDER BY previsao LIMIT 60")->fetchAll();
            finResp(false, 'ok', ['linhas' => $linhas, 'pagina' => $pag, 'pp' => $pp,
                'total' => ['n' => (int) $tot['n'], 'bruto' => round((float) $tot['b'], 2), 'taxa' => round((float) $tot['t'], 2), 'liquido' => round((float) $tot['l'], 2)],
                'agenda' => array_map(fn($a) => ['data' => $a['previsao'], 'n' => (int) $a['n'], 'valor' => round((float) $a['v'], 2), 'atrasado' => $a['previsao'] < $hoje], $ag),
                'canais' => FC_CANAL_NOME]);
        }

        if ($action === 'conferencia') {
            $de = finData($_GET['de'] ?? null, 'Data inicial', false) ?? date('Y-m-d', strtotime($hoje . ' -30 days'));
            $ate = finData($_GET['ate'] ?? null, 'Data final', false) ?? $hoje;
            // 1) vendas da Cielo × sistema
            $st = $pdo->prepare("SELECT v.*, (SELECT COUNT(*) FROM fin_cartao_receber c WHERE c.cielo_venda_id = v.id) AS casados,
                                        (SELECT MIN(c.situacao) FROM fin_cartao_receber c WHERE c.cielo_venda_id = v.id) AS sit
                                   FROM fin_cielo_venda v WHERE v.data_venda BETWEEN ? AND ? ORDER BY v.data_venda, v.hora, v.id");
            $st->execute([$de, $ate]);
            $vendas = array_map(fn($v) => ['id' => (int) $v['id'], 'data' => $v['data_venda'], 'hora' => $v['hora'] ? substr($v['hora'], 0, 5) : null, 'nsu' => $v['nsu'],
                'canal' => FC_CANAL_NOME[fcCanal((string) $v['estabelecimento'], (string) $v['terminal'])] ?? '', 'bandeira' => $v['bandeira'], 'modalidade' => $v['modalidade'],
                'parcelas' => (int) $v['parcelas'], 'bruto' => (float) $v['bruto'], 'taxa' => (float) $v['taxa'], 'liquido' => (float) $v['liquido'], 'previsao' => $v['previsao'], 'pedido' => $v['pedido'],
                'situacao' => (int) $v['casados'] === 0 ? 'SO_CIELO' : ($v['sit'] === 'DIVERGENTE' ? 'DIVERGENTE' : 'CASADA')], $st->fetchAll());
            $st = $pdo->prepare("SELECT c.id, c.canal, c.nsu, c.bandeira, c.modalidade, c.data_venda, SUM(c.bruto) bruto, COUNT(*) parcelas, MIN(t.descricao) titulo
                                   FROM fin_cartao_receber c LEFT JOIN fin_titulo t ON t.id = c.titulo_id
                                  WHERE c.cielo_venda_id IS NULL AND c.situacao <> 'CANCELADO' AND c.data_venda BETWEEN ? AND ?
                                  GROUP BY c.canal, c.nsu, c.data_venda, COALESCE(c.baixa_id, 0), COALESCE(c.titulo_id, 0) ORDER BY c.data_venda");
            $st->execute([$de, $ate]);
            $soSistema = array_map(fn($c) => ['id' => (int) $c['id'], 'canal' => FC_CANAL_NOME[$c['canal']] ?? $c['canal'], 'nsu' => $c['nsu'], 'bandeira' => $c['bandeira'],
                'modalidade' => $c['modalidade'], 'data' => $c['data_venda'], 'bruto' => round((float) $c['bruto'], 2), 'parcelas' => (int) $c['parcelas'], 'titulo' => $c['titulo']], $st->fetchAll());
            // 2) depósitos por dia: previsto (Cielo) × extrato do Banco do Brasil (linhas com CIELO)
            $st = $pdo->prepare("SELECT previsao d, SUM(liquido) v, COUNT(*) n FROM fin_cielo_venda WHERE previsao BETWEEN ? AND ? GROUP BY previsao ORDER BY previsao");
            $st->execute([$de, date('Y-m-d', strtotime($ate . ' +35 days'))]);
            $prev = [];
            foreach ($st->fetchAll() as $r) $prev[$r['d']] = ['previsto' => round((float) $r['v'], 2), 'vendas' => (int) $r['n']];
            $ext = [];
            if (froTabela($pdo, 'fin_extrato')) {
                $st = $pdo->prepare("SELECT e.id, e.data, e.valor, e.situacao, e.descricao FROM fin_extrato e JOIN fin_conta c ON c.id = e.conta_id
                                      WHERE c.banco = 'Banco do Brasil' AND e.valor > 0 AND UPPER(e.descricao) LIKE '%CIELO%' AND e.data BETWEEN ? AND ?");
                $st->execute([$de, date('Y-m-d', strtotime($ate . ' +35 days'))]);
                foreach ($st->fetchAll() as $e) {
                    $ext[$e['data']]['valor'] = round(($ext[$e['data']]['valor'] ?? 0) + (float) $e['valor'], 2);
                    $ext[$e['data']]['ids'][] = (int) $e['id'];
                    $ext[$e['data']]['conciliado'] = ($ext[$e['data']]['conciliado'] ?? true) && $e['situacao'] !== 'PENDENTE';
                }
            }
            $dias = array_unique(array_merge(array_keys($prev), array_keys($ext)));
            sort($dias);
            $depositos = array_map(fn($d) => ['data' => $d, 'previsto' => $prev[$d]['previsto'] ?? 0.0, 'vendas' => $prev[$d]['vendas'] ?? 0, 'extrato' => $ext[$d]['valor'] ?? null,
                'extrato_ids' => $ext[$d]['ids'] ?? [], 'conciliado' => $ext[$d]['conciliado'] ?? false,
                'diferenca' => isset($ext[$d]) ? round($ext[$d]['valor'] - ($prev[$d]['previsto'] ?? 0), 2) : null, 'futuro' => $d > $hoje], $dias);
            // 3) taxas cobradas × cadastradas
            $st = $pdo->prepare("SELECT estabelecimento, terminal, bandeira, modalidade, COUNT(*) n, SUM(bruto) b, SUM(taxa) t FROM fin_cielo_venda
                                  WHERE data_venda BETWEEN ? AND ? GROUP BY estabelecimento, terminal, bandeira, modalidade");
            $st->execute([$de, $ate]);
            $tx = [];
            foreach ($st->fetchAll() as $r) {
                $canal = fcCanal((string) $r['estabelecimento'], (string) $r['terminal']);
                $k = ($canal === 'SITE' ? 'SITE' : 'MAQUINA') . '|' . $r['bandeira'] . '|' . $r['modalidade'];
                $tx[$k] = $tx[$k] ?? ['canal' => $canal === 'SITE' ? 'Site' : 'Máquinas', 'bandeira' => $r['bandeira'], 'modalidade' => $r['modalidade'], 'n' => 0, 'bruto' => 0.0, 'taxa' => 0.0,
                    'cadastrada' => (froTaxa($pdo, $canal, $r['bandeira'], (string) $r['modalidade'])['pct'] ?? null)];
                $tx[$k]['n'] += (int) $r['n'];
                $tx[$k]['bruto'] = round($tx[$k]['bruto'] + (float) $r['b'], 2);
                $tx[$k]['taxa'] = round($tx[$k]['taxa'] + (float) $r['t'], 2);
            }
            foreach ($tx as &$t) $t['cobrada'] = $t['bruto'] > 0 ? round($t['taxa'] / $t['bruto'] * 100, 2) : null;
            unset($t);
            $ult = $pdo->query('SELECT MAX(criado_em) FROM fin_cielo_venda')->fetchColumn();
            finResp(false, 'ok', ['de' => $de, 'ate' => $ate, 'vendas' => $vendas, 'so_sistema' => $soSistema, 'depositos' => $depositos, 'taxas' => array_values($tx),
                'ultima_importacao' => $ult ?: null,
                'resumo' => ['cielo' => count($vendas), 'casadas' => count(array_filter($vendas, fn($v) => $v['situacao'] === 'CASADA')),
                    'divergentes' => count(array_filter($vendas, fn($v) => $v['situacao'] === 'DIVERGENTE')), 'so_cielo' => count(array_filter($vendas, fn($v) => $v['situacao'] === 'SO_CIELO')),
                    'so_sistema' => count($soSistema)]]);
        }

        if ($action === 'taxas') {
            $r = $pdo->query('SELECT * FROM fin_cartao_taxa ORDER BY canal, modalidade, bandeira')->fetchAll();
            finResp(false, 'ok', array_map(fn($t) => ['id' => (int) $t['id'], 'canal' => $t['canal'], 'bandeira' => $t['bandeira'], 'modalidade' => $t['modalidade'],
                'pct' => (float) $t['pct'], 'prazo_dias' => (int) $t['prazo_dias'], 'ativo' => (int) $t['ativo'] === 1], $r));
        }
        finResp(true, 'Ação inválida.', null, 400);
    }

    if ($metodo !== 'POST') {
        finResp(true, 'Ação inválida.', null, 400);
    }

    if ($action === 'importar') {
        $f = $_FILES['arquivo'] ?? null;
        if (!$f || ($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) finResp(true, 'Envie o arquivo da Cielo (CSV de vendas ou TXT do Extrato Eletrônico).', null, 400);
        if ((int) $f['size'] > 8 * 1024 * 1024) finResp(true, 'Arquivo maior que 8 MB: exporte um período menor.', null, 400);
        try {
            $r = fcImportar($pdo, (string) file_get_contents($f['tmp_name']), $euId ?: null, 'tela'); // 04/12/2026: mesma função da rotina diária
        } catch (RuntimeException $e) {
            if ($e instanceof PDOException) throw $e; // erro de banco segue para o tratamento geral
            finResp(true, $e->getMessage(), null, $e->getCode() >= 400 && $e->getCode() < 600 ? $e->getCode() : 400);
        }
        finResp(false, $r['msg'], ['novas' => $r['novas'], 'conferidos' => $r['conferidos'], 'divergentes' => $r['divergentes']]);
    }

    $in = finEntrada();
    switch ($action) {
        case 'casar': {
            froSincronizar($pdo, $euId, true);
            $pdo->beginTransaction();
            $c = fcCasar($pdo);
            $pdo->commit();
            finResp(false, $c['conferidos'] . ' conferida(s)' . ($c['divergentes'] ? ', ' . $c['divergentes'] . ' com diferença' : '') . '.', $c);
        }

        case 'ligar': {
            $vid = finId($in['cielo_venda_id'] ?? null) ?? finResp(true, 'Escolha a venda da Cielo.', null, 400);
            $ids = array_values(array_unique(array_filter(array_map('intval', (array) ($in['cartao_ids'] ?? [])))));
            if (!$ids) finResp(true, 'Escolha o cartão a receber.', null, 400);
            $st = $pdo->prepare('SELECT * FROM fin_cielo_venda WHERE id = ?');
            $st->execute([$vid]);
            $v = $st->fetch() ?: finResp(true, 'Venda da Cielo não encontrada.', null, 404);
            $pdo->beginTransaction();
            // se o cartão escolhido é parcela, liga todas as parcelas da mesma venda
            $todos = [];
            $sel = $pdo->prepare("SELECT * FROM fin_cartao_receber WHERE id = ? AND situacao <> 'CANCELADO'");
            $irm = $pdo->prepare("SELECT * FROM fin_cartao_receber WHERE situacao <> 'CANCELADO' AND data_venda = ? AND canal = ? AND nsu = ? AND COALESCE(baixa_id, 0) = ? AND COALESCE(titulo_id, 0) = ?");
            foreach ($ids as $cid) {
                $sel->execute([$cid]);
                $c = $sel->fetch();
                if (!$c) continue;
                $irm->execute([$c['data_venda'], $c['canal'], $c['nsu'], (int) $c['baixa_id'], (int) $c['titulo_id']]);
                foreach ($irm->fetchAll() as $x) $todos[(int) $x['id']] = $x;
            }
            if (!$todos) { $pdo->rollBack(); finResp(true, 'Cartão a receber não encontrado.', null, 404); }
            $soma = round(array_sum(array_map(fn($c) => (float) $c['bruto'], $todos)), 2);
            $sit = abs($soma - (float) $v['bruto']) <= 0.05 ? 'CONFERIDO' : 'DIVERGENTE';
            $n = count($todos);
            $acum = 0.0;
            $i = 0;
            $upd = $pdo->prepare('UPDATE fin_cartao_receber SET cielo_venda_id = ?, nsu = ?, bandeira = COALESCE(?, bandeira), taxa = ?, liquido = ?, situacao = ?, conferido_por = ?, conferido_em = NOW() WHERE id = ?');
            foreach ($todos as $c) {
                $i++;
                $tx = $i === $n ? round((float) $v['taxa'] - $acum, 2) : round((float) $v['taxa'] * (float) $c['bruto'] / max(0.01, (float) $v['bruto']), 2);
                $acum += $tx;
                $upd->execute([$vid, $v['nsu'], $v['bandeira'], $tx, round((float) $c['bruto'] - $tx, 2), $sit, $euId ?: null, (int) $c['id']]);
            }
            finLog($pdo, 'fin_cartao_receber', (int) array_key_first($todos), 'ligou_cielo', ['cielo_venda_id' => $vid, 'nsu' => $v['nsu'], 'situacao' => $sit]);
            $pdo->commit();
            finResp(false, $sit === 'CONFERIDO' ? 'Venda conferida.' : 'Ligado, mas com diferença de valor: ' . number_format($soma, 2, ',', '.') . ' no sistema × ' . number_format((float) $v['bruto'], 2, ',', '.') . ' na Cielo.');
        }

        case 'depositar': {
            $data = finData($in['data'] ?? null, 'Data do depósito');
            $extratoId = finId($in['extrato_id'] ?? null);
            $pdo->beginTransaction();
            $st = $pdo->prepare("SELECT id, liquido, bruto FROM fin_cartao_receber WHERE previsao = ? AND situacao IN ('A_CONFERIR','CONFERIDO','DIVERGENTE') FOR UPDATE");
            $st->execute([$data]);
            $cs = $st->fetchAll();
            if (!$cs) { $pdo->rollBack(); finResp(true, 'Não há cartão a receber previsto para esse dia.', null, 404); }
            $pdo->prepare("UPDATE fin_cartao_receber SET situacao = 'DEPOSITADO', extrato_id = ?, conferido_por = COALESCE(conferido_por, ?) WHERE previsao = ? AND situacao IN ('A_CONFERIR','CONFERIDO','DIVERGENTE')")
                ->execute([$extratoId, $euId ?: null, $data]);
            if ($extratoId && froTabela($pdo, 'fin_extrato')) {
                $pdo->prepare("UPDATE fin_extrato SET situacao = 'CONCILIADO', vinculo_tabela = 'fin_cartao_receber', vinculo_id = ?, conciliado_por = ?, conciliado_em = NOW() WHERE id = ? AND situacao = 'PENDENTE'")
                    ->execute([(int) $cs[0]['id'], $euId ?: null, $extratoId]);
            }
            $v = round(array_sum(array_map(fn($c) => (float) ($c['liquido'] ?? $c['bruto']), $cs)), 2);
            finLog($pdo, 'fin_cartao_receber', null, 'depositou', ['previsao' => $data, 'linhas' => count($cs), 'valor' => $v, 'extrato_id' => $extratoId]);
            $pdo->commit();
            finResp(false, count($cs) . ' cartão(ões) a receber quitado(s) pelo depósito de ' . date('d/m/Y', strtotime($data)) . ' (R$ ' . number_format($v, 2, ',', '.') . ').');
        }

        case 'taxa': {
            $canal = in_array($in['canal'] ?? '', ['MAQUINA', 'SITE'], true) ? $in['canal'] : finResp(true, 'Canal inválido.', null, 400);
            $mod = in_array($in['modalidade'] ?? '', ['DEBITO', 'CREDITO', 'PARCELADO', 'PIX'], true) ? $in['modalidade'] : finResp(true, 'Modalidade inválida.', null, 400);
            $band = $mod === 'PIX' ? 'Pix' : (froBandeira($in['bandeira'] ?? '') ?? finResp(true, 'Informe a bandeira.', null, 400));
            $pct = finNum($in['pct'] ?? null);
            if ($pct === null || $pct < 0 || $pct > 20) finResp(true, 'Informe a taxa em % (entre 0 e 20).', null, 400);
            $prazo = max(0, min(400, (int) ($in['prazo_dias'] ?? 30)));
            $ativo = !isset($in['ativo']) || !empty($in['ativo']) ? 1 : 0;
            $pdo->prepare('INSERT INTO fin_cartao_taxa (canal, bandeira, modalidade, pct, prazo_dias, ativo) VALUES (?, ?, ?, ?, ?, ?)
                           ON DUPLICATE KEY UPDATE pct = VALUES(pct), prazo_dias = VALUES(prazo_dias), ativo = VALUES(ativo)')
                ->execute([$canal, $band, $mod, $pct, $prazo, $ativo]);
            finLog($pdo, 'fin_cartao_taxa', null, 'gravou', ['canal' => $canal, 'bandeira' => $band, 'modalidade' => $mod, 'pct' => $pct, 'prazo' => $prazo, 'ativo' => $ativo]);
            finResp(false, 'Taxa gravada. Vale para os próximos cartões a receber.');
        }
    }
    finResp(true, 'Ação inválida.', null, 400);
} catch (Throwable $e) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('[fin_cielo] ' . $e->getMessage() . ' @ ' . $e->getLine());
    finResp(true, 'Erro ao processar. Tente novamente.', null, 500);
}
