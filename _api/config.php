<?php
/**
 * DKSOFT Chatbot - Configuração, Autenticação por API Key, Rate Limit e Conexão PDO
 * Pasta: _api/config.php
 */

declare(strict_types=1);

// Bloqueia acesso direto via navegador se chamado diretamente sem passar por um endpoint
if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === 'config.php') {
    http_response_code(403);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['success' => false, 'code' => 'FORBIDDEN', 'error' => 'Acesso direto não permitido.'], JSON_UNESCAPED_UNICODE);
    exit;
}

/**
 * Carrega variáveis de um arquivo .env simples sem sobrescrever variáveis já definidas no ambiente.
 */
function dkApiLoadEnv(): array
{
    static $loadedVars = null;
    if ($loadedVars !== null) {
        return $loadedVars;
    }

    $loadedVars = [];
    // Ordem de carregamento (da base para o mais específico: _api/.env complementa ou sobrescreve config/.env)
    $candidates = [
        dirname(__DIR__) . '/.env',
        dirname(__DIR__) . '/config/.env',
        __DIR__ . '/.env',
    ];

    foreach ($candidates as $envFile) {
        if (!is_file($envFile) || !is_readable($envFile)) {
            continue;
        }

        $lines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if (!is_array($lines)) {
            continue;
        }

        foreach ($lines as $rawLine) {
            $line = trim($rawLine);
            if ($line === '' || $line[0] === '#') {
                continue;
            }
            $eqPos = strpos($line, '=');
            if ($eqPos === false) {
                continue;
            }

            $name = trim(substr($line, 0, $eqPos));
            $val = trim(substr($line, $eqPos + 1));
            if ($name === '') {
                continue;
            }

            // Remove aspas envolventes ("..." ou '...')
            $len = strlen($val);
            if ($len >= 2 && (($val[0] === '"' && $val[$len - 1] === '"') || ($val[0] === "'" && $val[$len - 1] === "'"))) {
                $val = substr($val, 1, -1);
            }

            $loadedVars[$name] = $val;
        }
    }

    return $loadedVars;
}

/**
 * Obtém o valor de uma variável de ambiente (.env ou ambiente do sistema).
 */
function dkApiEnv(string $name, ?string $default = null): ?string
{
    $sysVal = getenv($name);
    if ($sysVal !== false && trim((string) $sysVal) !== '') {
        return trim((string) $sysVal);
    }
    if (isset($_ENV[$name]) && trim((string) $_ENV[$name]) !== '') {
        return trim((string) $_ENV[$name]);
    }
    $vars = dkApiLoadEnv();
    if (array_key_exists($name, $vars)) {
        return $vars[$name];
    }
    return $default;
}

/**
 * Envia resposta JSON padronizada e encerra a execução.
 */
function dkApiSendJson(int $statusCode, array $payload): void
{
    http_response_code($statusCode);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate, private');
    header('Pragma: no-cache');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/**
 * Extrai a chave de API enviada pelo cliente via header X-API-Key ou Authorization: Bearer.
 */
function dkApiExtractProvidedKey(): string
{
    if (!empty($_SERVER['HTTP_X_API_KEY'])) {
        return trim((string) $_SERVER['HTTP_X_API_KEY']);
    }

    $authHeader = $_SERVER['HTTP_AUTHORIZATION']
        ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION']
        ?? '';

    if ($authHeader === '' && function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            foreach ($headers as $k => $v) {
                $lower = strtolower((string) $k);
                if ($lower === 'x-api-key' && trim((string) $v) !== '') {
                    return trim((string) $v);
                }
                if ($lower === 'authorization' && trim((string) $v) !== '') {
                    $authHeader = trim((string) $v);
                }
            }
        }
    }

    if ($authHeader !== '' && stripos($authHeader, 'Bearer ') === 0) {
        return trim(substr($authHeader, 7));
    }

    return '';
}

/**
 * Valida a chave secreta LOGIN_API_KEY em tempo constante (hash_equals).
 */
function dkApiVerifyKey(): void
{
    $expectedKey = dkApiEnv('LOGIN_API_KEY', '');
    if ($expectedKey === null || trim($expectedKey) === '') {
        dkApiSendJson(500, [
            'success' => false,
            'code' => 'API_KEY_NOT_CONFIGURED',
            'error' => 'A variável LOGIN_API_KEY não está configurada no arquivo .env do servidor.'
        ]);
    }

    $providedKey = dkApiExtractProvidedKey();
    if ($providedKey === '' || !hash_equals($expectedKey, $providedKey)) {
        dkApiSendJson(401, [
            'success' => false,
            'code' => 'UNAUTHORIZED',
            'error' => 'Chave de API ausente ou inválida.'
        ]);
    }
}

/**
 * Obtém o IP do cliente para controle de rate limit.
 */
function dkApiGetClientIp(): string
{
    if (!empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
        $parts = explode(',', (string) $_SERVER['HTTP_X_FORWARDED_FOR']);
        $first = trim($parts[0]);
        if (filter_var($first, FILTER_VALIDATE_IP)) {
            return $first;
        }
    }
    $remote = trim((string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown'));
    return $remote !== '' ? $remote : 'unknown';
}

/**
 * Rate limit baseado em arquivo por IP (padrão: 15 tentativas a cada 15 minutos, igual ao Node).
 */
function dkApiEnforceRateLimit(): void
{
    $maxAttempts = max(1, (int) (dkApiEnv('LOGIN_API_MAX_ATTEMPTS', '15') ?: 15));
    $windowSeconds = max(60, (int) (dkApiEnv('LOGIN_API_WINDOW_SECONDS', '900') ?: 900));

    $dir = rtrim(sys_get_temp_dir(), DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . 'dk_chatbot_login_api_rl';
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
    if (!is_dir($dir) || !is_writable($dir)) {
        return;
    }

    $ipHash = hash('sha256', dkApiGetClientIp());
    $filePath = $dir . DIRECTORY_SEPARATOR . $ipHash . '.json';
    $now = time();

    $fp = @fopen($filePath, 'c+');
    if ($fp === false) {
        return;
    }

    if (flock($fp, LOCK_EX)) {
        $raw = stream_get_contents($fp);
        $record = is_string($raw) && $raw !== '' ? json_decode($raw, true) : null;

        if (!is_array($record) || !isset($record['windowStart'], $record['count']) || ($now - (int) $record['windowStart']) >= $windowSeconds) {
            $record = ['windowStart' => $now, 'count' => 1];
        } else {
            if ((int) $record['count'] >= $maxAttempts) {
                $retryAfter = max(1, $windowSeconds - ($now - (int) $record['windowStart']));
                flock($fp, LOCK_UN);
                fclose($fp);
                header('Retry-After: ' . $retryAfter);
                dkApiSendJson(429, [
                    'success' => false,
                    'code' => 'TOO_MANY_REQUESTS',
                    'error' => 'Muitas tentativas de acesso. Aguarde alguns minutos e tente novamente.'
                ]);
            }
            $record['count'] = (int) $record['count'] + 1;
        }

        ftruncate($fp, 0);
        rewind($fp);
        fwrite($fp, json_encode($record));
        fflush($fp);
        flock($fp, LOCK_UN);
    }

    fclose($fp);
}

/**
 * Cria conexão PDO com o banco DKSoft Central (onde fica TCLIENTES).
 */
function dkApiGetDksoftPdo(): PDO
{
    static $pdo = null;
    if ($pdo !== null) {
        return $pdo;
    }

    $host = dkApiEnv('DKSOFT_DB_HOST');
    $port = dkApiEnv('DKSOFT_DB_PORT', '3306');
    $dbName = dkApiEnv('DKSOFT_DB_NAME');
    $user = dkApiEnv('DKSOFT_DB_USER');
    $pass = dkApiEnv('DKSOFT_DB_PASSWORD', '') ?? '';

    if (!$host || !$dbName || !$user) {
        dkApiSendJson(500, [
            'success' => false,
            'code' => 'DB_CONFIG_MISSING',
            'error' => 'Configuração do banco DKSOFT_DB_* ausente no servidor.'
        ]);
    }

    $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', $host, $port, $dbName);
    $pdo = new PDO($dsn, $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_TIMEOUT => 5,
    ]);

    return $pdo;
}

/**
 * Cria conexão PDO opcional com o banco Central do Chatbot (escola_configs) para recuperar o hash existente.
 */
function dkApiGetCentralPdoOptional(): ?PDO
{
    static $attempted = false;
    static $pdo = null;

    if ($attempted) {
        return $pdo;
    }
    $attempted = true;

    $host = dkApiEnv('CENTRAL_DB_HOST');
    $port = dkApiEnv('CENTRAL_DB_PORT', '3306');
    $dbName = dkApiEnv('CENTRAL_DB_NAME');
    $user = dkApiEnv('CENTRAL_DB_USER');
    $pass = dkApiEnv('CENTRAL_DB_PASSWORD', '') ?? '';

    if (!$host || !$dbName || !$user) {
        return null;
    }

    try {
        $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', $host, $port, $dbName);
        $pdo = new PDO($dsn, $user, $pass, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_TIMEOUT => 4,
        ]);
        return $pdo;
    } catch (Throwable $e) {
        return null;
    }
}
