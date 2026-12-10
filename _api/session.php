<?php
/**
 * DKSOFT Chatbot - Validação de sessão ativa da escola
 * Pasta: _api/session.php
 *
 * Métodos aceitos: GET ou POST
 * Headers exigidos (um dos dois):
 *   X-API-Key: <LOGIN_API_KEY>
 *   Authorization: Bearer <LOGIN_API_KEY>
 *
 * Token de sessão (qualquer uma das opções):
 *   Header: X-Session-Token: <session_token>
 *   Body JSON / Form: { "session_token": "<session_token>" }
 *   Query: ?session_token=<session_token>
 */

declare(strict_types=1);

require_once __DIR__ . '/config.php';

$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));

if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($method !== 'POST' && $method !== 'GET') {
    header('Allow: GET, POST, OPTIONS');
    dkApiSendJson(405, [
        'success' => false,
        'code' => 'METHOD_NOT_ALLOWED',
        'error' => 'Método não permitido. Utilize GET ou POST.'
    ]);
}

dkApiVerifyKey();

$input = dkApiReadRequestBody();
$sessionToken = dkApiExtractSessionToken($input);

try {
    $result = dkApiValidateActiveSession($sessionToken);

    if (empty($result['valid'])) {
        dkApiSendJson(401, [
            'success' => false,
            'authenticated' => false,
            'relogin_required' => true,
            'code' => $result['code'] ?? 'INVALID_SESSION',
            'error' => $result['error'] ?? 'Sessão expirada ou encerrada. Faça login novamente.'
        ]);
    }

    dkApiSendJson(200, [
        'success' => true,
        'authenticated' => true,
        'relogin_required' => false,
        'session_id' => $result['session_id'],
        'id_atendimento' => $result['id_atendimento'],
        'hash' => $result['hash'],
        'origin' => $result['origin'],
        'expires_at' => $result['expires_at']
    ]);
} catch (Throwable $err) {
    error_log('[DKChatBot _api/session.php] Erro interno: ' . $err->getMessage());
    dkApiSendJson(500, [
        'success' => false,
        'code' => 'INTERNAL_ERROR',
        'error' => 'Erro interno ao verificar a sessão.'
    ]);
}
