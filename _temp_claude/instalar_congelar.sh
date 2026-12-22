#!/bin/bash
# 22/12/2026: "congelar" do PC 1 para a volta segura.
# Com o arquivo /run/pai-reserva-congelado presente, o PC recusa GRAVACOES (POST/PUT/PATCH/DELETE) com 503
# "Sistema atualizando"; leituras seguem normais. Sem o arquivo (o normal), nao faz nada.
# /run e apagado a cada reinicio do Linux: um PC reiniciado nunca fica congelado por engano.
# Uso: wsl -d Ubuntu -u root bash /mnt/c/PAI-Reserva/instalar_congelar.sh
set -u
DIR=/usr/local/lib/pai-reserva
mkdir -p $DIR
cat > $DIR/congelar.php <<'PHP'
<?php
// PAI Reserva - congelar (22/12/2026). Roda antes de cada pagina do PC (auto_prepend_file).
if (PHP_SAPI !== 'cli' && is_file('/run/pai-reserva-congelado')) {
    $m = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    if (in_array($m, ['POST', 'PUT', 'PATCH', 'DELETE'], true)) {
        if (!headers_sent()) {
            http_response_code(503);
            header('Content-Type: application/json; charset=utf-8');
            header('Retry-After: 30');
            header('Cache-Control: no-store');
        }
        $msg = 'Sistema atualizando. Tente novamente em instantes.';
        echo json_encode(['ok' => false, 'sucesso' => false, 'success' => false, 'erro' => $msg, 'msg' => $msg], JSON_UNESCAPED_UNICODE);
        exit;
    }
}
PHP
chmod 644 $DIR/congelar.php
php -l $DIR/congelar.php || { echo "ERRO de sintaxe no congelar.php"; exit 1; }
cat > /etc/apache2/conf-available/pai-congelar.conf <<'CONF'
# PAI Reserva - congelar (22/12/2026): vale para todos os sites do PC
php_value auto_prepend_file /usr/local/lib/pai-reserva/congelar.php
CONF
a2enconf pai-congelar >/dev/null
if ! apache2ctl configtest 2>&1 | grep -q 'Syntax OK'; then
  a2disconf pai-congelar >/dev/null; echo "ERRO na configuracao do Apache: desfeito, nada mudou."; apache2ctl configtest; exit 1
fi
systemctl reload apache2
sleep 2
API='Host: api.planoassistencialintegrado.com.br'
t() { curl -s -o /dev/null -w '%{http_code}' -X $1 -H "$API" http://127.0.0.1/pai_quem_sou.php; }
rm -f /run/pai-reserva-congelado
echo "--- TESTE (no proprio PC, nao afeta o app, que esta na HostGator)"
echo "normal:     GET=$(t GET)  POST=$(t POST)   (esperado: GET 200, POST diferente de 503)"
touch /run/pai-reserva-congelado
echo "congelado:  GET=$(t GET)  POST=$(t POST)   (esperado: GET 200, POST 503)"
rm -f /run/pai-reserva-congelado
echo "descongelado: POST=$(t POST)   (esperado: diferente de 503)"
echo "OK. Para congelar: touch /run/pai-reserva-congelado | para descongelar: rm /run/pai-reserva-congelado"
echo "Para desinstalar: a2disconf pai-congelar && systemctl reload apache2"
