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

/**
 * Lê payload JSON ou form-urlencoded do corpo da requisição (com fallback em $_GET).
 */
function dkApiReadRequestBody(): array
{
    $rawBody = file_get_contents('php://input');
    if (is_string($rawBody) && trim($rawBody) !== '') {
        $decoded = json_decode($rawBody, true);
        if (is_array($decoded)) {
            return $decoded;
        }
    }
    if (!empty($_POST)) {
        return $_POST;
    }
    return [];
}

/**
 * Extrai o session_token enviado via header X-Session-Token, body ou query string.
 */
function dkApiExtractSessionToken(array $input = []): string
{
    if (!empty($_SERVER['HTTP_X_SESSION_TOKEN'])) {
        return trim((string) $_SERVER['HTTP_X_SESSION_TOKEN']);
    }
    if (function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            foreach ($headers as $k => $v) {
                if (strtolower((string) $k) === 'x-session-token' && trim((string) $v) !== '') {
                    return trim((string) $v);
                }
            }
        }
    }
    if (!empty($input['session_token'])) {
        return trim((string) $input['session_token']);
    }
    if (!empty($input['token'])) {
        return trim((string) $input['token']);
    }
    if (!empty($_GET['session_token'])) {
        return trim((string) $_GET['session_token']);
    }
    return '';
}

function dkApiBase64UrlEncode(string $data): string
{
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function dkApiBase64UrlDecode(string $str): string
{
    $b64 = strtr($str, '-_', '+/');
    $pad = strlen($b64) % 4;
    if ($pad > 0) {
        $b64 .= str_repeat('=', 4 - $pad);
    }
    $decoded = base64_decode($b64, true);
    return $decoded === false ? '' : $decoded;
}

/**
 * Deriva a mesma chave HMAC-SHA256 (32 bytes raw) utilizada pelo adminAuthService.js do Node.
 */
function dkApiGetSessionSecret(): string
{
    $base = trim((string) (dkApiEnv('ADMIN_SESSION_SECRET', '') ?? ''));
    if ($base === '') {
        $base = trim((string) (dkApiEnv('PORTAL_ALUNO_KEY', '') ?? ''));
    }
    if ($base === '') {
        $base = trim((string) (dkApiEnv('LOGIN_API_KEY', '') ?? ''));
    }
    return hash('sha256', 'dksoft_admin_session_v1:' . $base, true);
}

/**
 * Garante que a tabela auth_sessions exista no banco Central do Chatbot (compartilhada com /admin).
 */
function dkApiEnsureSessionsTable(PDO $centralPdo): void
{
    static $ensured = false;
    if ($ensured) {
        return;
    }
    $centralPdo->exec("
        CREATE TABLE IF NOT EXISTS auth_sessions (
            id BIGINT AUTO_INCREMENT PRIMARY KEY,
            session_id VARCHAR(64) NOT NULL UNIQUE,
            token_hash CHAR(64) NOT NULL UNIQUE,
            id_atendimento INT NOT NULL,
            school_hash VARCHAR(64) NOT NULL,
            origin VARCHAR(20) NOT NULL DEFAULT 'admin',
            ip_address VARCHAR(64) DEFAULT NULL,
            user_agent VARCHAR(255) DEFAULT NULL,
            revoked TINYINT(1) NOT NULL DEFAULT 0,
            revoked_reason VARCHAR(100) DEFAULT NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            expires_at DATETIME NOT NULL,
            INDEX idx_auth_sessions_school (id_atendimento, revoked),
            INDEX idx_auth_sessions_expires (expires_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
    ");
    $ensured = true;
}

function dkApiGetFallbackSessionDir(): string
{
    $dir = rtrim(sys_get_temp_dir(), DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . 'dk_chatbot_login_api_sessions';
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
    return $dir;
}

function dkApiGetDefaultSessionTtlSeconds(): int
{
    $hoursRaw = dkApiEnv('LOGIN_API_SESSION_TTL_HOURS', dkApiEnv('ADMIN_SESSION_TTL_HOURS', '12'));
    $hours = is_numeric($hoursRaw) ? (float) $hoursRaw : 12.0;
    if ($hours <= 0) {
        $hours = 12.0;
    }
    $hours = min(24.0 * 30.0, max(0.05, $hours));
    return (int) round($hours * 3600);
}

/**
 * Cria e persiste uma nova sessão de login para a escola (no banco central auth_sessions ou fallback em arquivo).
 */
function dkApiCreateSession(int $idAtendimento, string $schoolHash, array $options = []): array
{
    $defaultTtl = dkApiGetDefaultSessionTtlSeconds();
    $requestedTtl = isset($options['ttl_seconds']) && is_numeric($options['ttl_seconds'])
        ? (int) $options['ttl_seconds']
        : $defaultTtl;
    $ttlSeconds = min(2592000, max(60, $requestedTtl > 0 ? $requestedTtl : $defaultTtl));

    $nowSec = time();
    $expSec = $nowSec + $ttlSeconds;
    $nowMs = $nowSec * 1000;
    $expMs = $expSec * 1000;

    $sessionId = bin2hex(random_bytes(16));
    $origin = isset($options['origin']) && in_array($options['origin'], ['api', 'admin'], true)
        ? (string) $options['origin']
        : 'api';

    $payload = [
        'jti' => $sessionId,
        'sid' => (string) $idAtendimento,
        'hash' => $schoolHash,
        'org' => $origin,
        'iat' => $nowMs,
        'exp' => $expMs,
    ];

    $encodedPayload = dkApiBase64UrlEncode((string) json_encode($payload, JSON_UNESCAPED_SLASHES));
    $sig = hash_hmac('sha256', $encodedPayload, dkApiGetSessionSecret(), true);
    $token = $encodedPayload . '.' . dkApiBase64UrlEncode($sig);
    $tokenHash = hash('sha256', $token);

    $singleSessionEnv = strtolower(trim((string) (dkApiEnv('LOGIN_API_SINGLE_SESSION', 'false') ?? 'false'))) === 'true';
    $revokePrevious = !empty($options['revoke_previous']) || $singleSessionEnv;

    $ip = substr(dkApiGetClientIp(), 0, 64);
    $ua = isset($_SERVER['HTTP_USER_AGENT']) ? substr(trim((string) $_SERVER['HTTP_USER_AGENT']), 0, 255) : null;
    $expiresMysql = date('Y-m-d H:i:s', $expSec);

    $centralPdo = dkApiGetCentralPdoOptional();
    if ($centralPdo !== null) {
        dkApiEnsureSessionsTable($centralPdo);

        if ($revokePrevious) {
            $revStmt = $centralPdo->prepare(
                "UPDATE auth_sessions SET revoked = 1, revoked_reason = 'new_login' WHERE id_atendimento = ? AND origin = ? AND revoked = 0"
            );
            $revStmt->execute([$idAtendimento, $origin]);
        }

        $insStmt = $centralPdo->prepare("
            INSERT INTO auth_sessions (
                session_id, token_hash, id_atendimento, school_hash, origin,
                ip_address, user_agent, revoked, created_at, last_seen_at, expires_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, NOW(), NOW(), ?)
        ");
        $insStmt->execute([
            $sessionId,
            $tokenHash,
            $idAtendimento,
            $schoolHash,
            $origin,
            $ip ?: null,
            $ua ?: null,
            $expiresMysql,
        ]);

        if (mt_rand(1, 15) === 1) {
            try {
                $centralPdo->exec("DELETE FROM auth_sessions WHERE expires_at < DATE_SUB(NOW(), INTERVAL 2 DAY)");
            } catch (Throwable $cleanupErr) {
            }
        }
    } else {
        $dir = dkApiGetFallbackSessionDir();
        if ($revokePrevious && is_dir($dir)) {
            foreach (glob($dir . DIRECTORY_SEPARATOR . '*.json') ?: [] as $existingFile) {
                $rec = json_decode((string) @file_get_contents($existingFile), true);
                if (is_array($rec) && (int) ($rec['id_atendimento'] ?? 0) === $idAtendimento && ($rec['origin'] ?? 'api') === $origin) {
                    $rec['revoked'] = 1;
                    $rec['revoked_reason'] = 'new_login';
                    @file_put_contents($existingFile, json_encode($rec));
                }
            }
        }
        $fileRecord = [
            'session_id' => $sessionId,
            'token_hash' => $tokenHash,
            'id_atendimento' => $idAtendimento,
            'school_hash' => $schoolHash,
            'origin' => $origin,
            'revoked' => 0,
            'revoked_reason' => null,
            'created_at' => date('Y-m-d H:i:s', $nowSec),
            'last_seen_at' => date('Y-m-d H:i:s', $nowSec),
            'expires_at_ts' => $expSec,
            'expires_at' => $expiresMysql,
        ];
        @file_put_contents($dir . DIRECTORY_SEPARATOR . $sessionId . '.json', json_encode($fileRecord), LOCK_EX);
    }

    return [
        'token' => $token,
        'session_id' => $sessionId,
        'expires_at' => date('c', $expSec),
        'ttl_seconds' => $ttlSeconds,
    ];
}

/**
 * Valida assinatura HMAC-SHA256 e validade temporal do token antes de consultar o banco.
 */
function dkApiVerifySessionTokenSignature(string $token): ?array
{
    $token = trim($token);
    if ($token === '' || strpos($token, '.') === false) {
        return null;
    }

    $parts = explode('.', $token);
    if (count($parts) !== 2 || $parts[0] === '' || $parts[1] === '') {
        return null;
    }

    [$encodedPayload, $encodedSig] = $parts;
    $expectedSig = hash_hmac('sha256', $encodedPayload, dkApiGetSessionSecret(), true);
    $providedSig = dkApiBase64UrlDecode($encodedSig);

    if ($providedSig === '' || strlen($expectedSig) !== strlen($providedSig) || !hash_equals($expectedSig, $providedSig)) {
        return null;
    }

    $jsonPayload = dkApiBase64UrlDecode($encodedPayload);
    $payload = $jsonPayload !== '' ? json_decode($jsonPayload, true) : null;
    if (!is_array($payload) || empty($payload['jti']) || empty($payload['sid']) || empty($payload['hash']) || empty($payload['exp'])) {
        return null;
    }

    return $payload;
}

/**
 * Valida se o session_token existe, não expirou e não foi revogado no banco (ou fallback em arquivo).
 */
function dkApiValidateActiveSession(string $token): array
{
    $token = trim($token);
    if ($token === '') {
        return [
            'valid' => false,
            'code' => 'MISSING_SESSION_TOKEN',
            'error' => 'Token de sessão não informado. Faça login novamente.',
        ];
    }

    $parsed = dkApiVerifySessionTokenSignature($token);
    if ($parsed === null) {
        return [
            'valid' => false,
            'code' => 'INVALID_SESSION',
            'error' => 'Sessão inválida. Faça login novamente.',
        ];
    }

    if ((time() * 1000) > (int) $parsed['exp']) {
        return [
            'valid' => false,
            'code' => 'SESSION_EXPIRED',
            'error' => 'Sessão expirada. Faça login novamente.',
        ];
    }

    $sessionId = (string) $parsed['jti'];
    $tokenHash = hash('sha256', $token);

    $centralPdo = dkApiGetCentralPdoOptional();
    if ($centralPdo !== null) {
        dkApiEnsureSessionsTable($centralPdo);
        $stmt = $centralPdo->prepare("
            SELECT session_id, id_atendimento, school_hash, origin, revoked, revoked_reason,
                   (expires_at <= NOW()) AS is_expired, expires_at
            FROM auth_sessions
            WHERE session_id = ? AND token_hash = ?
            LIMIT 1
        ");
        $stmt->execute([$sessionId, $tokenHash]);
        $row = $stmt->fetch();

        if (!$row) {
            return [
                'valid' => false,
                'code' => 'SESSION_NOT_FOUND',
                'error' => 'Sessão não localizada ou encerrada. Faça login novamente.',
            ];
        }
        if ((int) $row['revoked'] === 1) {
            return [
                'valid' => false,
                'code' => 'SESSION_REVOKED',
                'error' => 'Sessão encerrada. Faça login novamente.',
            ];
        }
        if ((int) $row['is_expired'] === 1) {
            return [
                'valid' => false,
                'code' => 'SESSION_EXPIRED',
                'error' => 'Sessão expirada. Faça login novamente.',
            ];
        }

        try {
            $uStmt = $centralPdo->prepare('UPDATE auth_sessions SET last_seen_at = NOW() WHERE session_id = ?');
            $uStmt->execute([$sessionId]);
        } catch (Throwable $touchErr) {
        }

        $expTimestamp = strtotime((string) $row['expires_at']);
        return [
            'valid' => true,
            'session_id' => (string) $row['session_id'],
            'id_atendimento' => (int) $row['id_atendimento'],
            'hash' => (string) $row['school_hash'],
            'origin' => (string) ($row['origin'] ?? 'api'),
            'expires_at' => $expTimestamp ? date('c', $expTimestamp) : (string) $row['expires_at'],
        ];
    }

    // Fallback em arquivo local caso CENTRAL_DB não esteja configurado
    $file = dkApiGetFallbackSessionDir() . DIRECTORY_SEPARATOR . basename($sessionId) . '.json';
    if (!is_file($file)) {
        return [
            'valid' => false,
            'code' => 'SESSION_NOT_FOUND',
            'error' => 'Sessão não localizada ou encerrada. Faça login novamente.',
        ];
    }
    $rec = json_decode((string) @file_get_contents($file), true);
    if (!is_array($rec) || !hash_equals((string) ($rec['token_hash'] ?? ''), $tokenHash)) {
        return [
            'valid' => false,
            'code' => 'INVALID_SESSION',
            'error' => 'Sessão inválida. Faça login novamente.',
        ];
    }
    if ((int) ($rec['revoked'] ?? 0) === 1) {
        return [
            'valid' => false,
            'code' => 'SESSION_REVOKED',
            'error' => 'Sessão encerrada. Faça login novamente.',
        ];
    }
    if (time() >= (int) ($rec['expires_at_ts'] ?? 0)) {
        return [
            'valid' => false,
            'code' => 'SESSION_EXPIRED',
            'error' => 'Sessão expirada. Faça login novamente.',
        ];
    }

    return [
        'valid' => true,
        'session_id' => (string) $rec['session_id'],
        'id_atendimento' => (int) $rec['id_atendimento'],
        'hash' => (string) $rec['school_hash'],
        'origin' => (string) ($rec['origin'] ?? 'api'),
        'expires_at' => date('c', (int) $rec['expires_at_ts']),
    ];
}

/**
 * Revoga sessões para forçar novo login (por token, session_id, id_atendimento ou globalmente com revoke_all=true).
 */
function dkApiRevokeSessions(array $criteria): int
{
    $sessionToken = trim((string) ($criteria['session_token'] ?? ''));
    $sessionId = trim((string) ($criteria['session_id'] ?? ''));
    $rawSchoolId = trim((string) ($criteria['id_atendimento'] ?? ''));
    $revokeAll = !empty($criteria['revoke_all']) && ($criteria['revoke_all'] === true || $criteria['revoke_all'] === 'true' || $criteria['revoke_all'] === 1 || $criteria['revoke_all'] === '1');
    $rawScope = strtolower(trim((string) ($criteria['scope'] ?? 'all')));
    $scope = in_array($rawScope, ['all', 'api', 'admin'], true) ? $rawScope : 'all';
    $reason = substr(trim((string) ($criteria['reason'] ?? 'forced_relogin')) ?: 'forced_relogin', 0, 100);

    $centralPdo = dkApiGetCentralPdoOptional();
    if ($centralPdo !== null) {
        dkApiEnsureSessionsTable($centralPdo);

        if ($sessionToken !== '') {
            $th = hash('sha256', $sessionToken);
            $stmt = $centralPdo->prepare('UPDATE auth_sessions SET revoked = 1, revoked_reason = ? WHERE token_hash = ? AND revoked = 0');
            $stmt->execute([$reason, $th]);
            return $stmt->rowCount();
        }

        if ($sessionId !== '') {
            $stmt = $centralPdo->prepare('UPDATE auth_sessions SET revoked = 1, revoked_reason = ? WHERE session_id = ? AND revoked = 0');
            $stmt->execute([$reason, $sessionId]);
            return $stmt->rowCount();
        }

        if ($rawSchoolId !== '') {
            if (!preg_match('/^\d{1,10}$/', $rawSchoolId)) {
                dkApiSendJson(400, [
                    'success' => false,
                    'code' => 'INVALID_SCHOOL_ID',
                    'error' => 'id_atendimento inválido para revogação de sessão.',
                ]);
            }
            $sql = 'UPDATE auth_sessions SET revoked = 1, revoked_reason = ? WHERE id_atendimento = ? AND revoked = 0';
            $params = [$reason, (int) $rawSchoolId];
            if ($scope !== 'all') {
                $sql .= ' AND origin = ?';
                $params[] = $scope;
            }
            $stmt = $centralPdo->prepare($sql);
            $stmt->execute($params);
            return $stmt->rowCount();
        }

        if ($revokeAll) {
            $sql = 'UPDATE auth_sessions SET revoked = 1, revoked_reason = ? WHERE revoked = 0';
            $params = [$reason];
            if ($scope !== 'all') {
                $sql .= ' AND origin = ?';
                $params[] = $scope;
            }
            $stmt = $centralPdo->prepare($sql);
            $stmt->execute($params);
            return $stmt->rowCount();
        }
    } else {
        $dir = dkApiGetFallbackSessionDir();
        $count = 0;
        if (is_dir($dir)) {
            $targetHash = $sessionToken !== '' ? hash('sha256', $sessionToken) : '';
            foreach (glob($dir . DIRECTORY_SEPARATOR . '*.json') ?: [] as $f) {
                $rec = json_decode((string) @file_get_contents($f), true);
                if (!is_array($rec) || (int) ($rec['revoked'] ?? 0) === 1) {
                    continue;
                }
                $match = false;
                if ($targetHash !== '' && hash_equals((string) ($rec['token_hash'] ?? ''), $targetHash)) {
                    $match = true;
                } elseif ($sessionId !== '' && ($rec['session_id'] ?? '') === $sessionId) {
                    $match = true;
                } elseif ($rawSchoolId !== '' && (int) ($rec['id_atendimento'] ?? 0) === (int) $rawSchoolId && ($scope === 'all' || ($rec['origin'] ?? 'api') === $scope)) {
                    $match = true;
                } elseif ($revokeAll && ($scope === 'all' || ($rec['origin'] ?? 'api') === $scope)) {
                    $match = true;
                }
                if ($match) {
                    $rec['revoked'] = 1;
                    $rec['revoked_reason'] = $reason;
                    @file_put_contents($f, json_encode($rec), LOCK_EX);
                    $count++;
                }
            }
        }
        if ($sessionToken !== '' || $sessionId !== '' || $rawSchoolId !== '' || $revokeAll) {
            return $count;
        }
    }

    dkApiSendJson(400, [
        'success' => false,
        'code' => 'MISSING_REVOKE_CRITERIA',
        'error' => 'Informe session_token, session_id, id_atendimento ou revoke_all=true para revogar sessões.',
    ]);
    return 0;
}
