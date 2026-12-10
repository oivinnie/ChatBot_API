<?php
/**
 * DKSOFT Chatbot - Encerramento / Revogação forçada de sessão (forçar novo login)
 * Pasta: _api/logout.php
 *
 * Método: POST
 * Headers exigidos (um dos dois):
 *   X-API-Key: <LOGIN_API_KEY>
 *   Authorization: Bearer <LOGIN_API_KEY>
 *
 * Formas de uso no Body (JSON ou form-urlencoded):
 *   1) Encerrar um token específico:
 *      { "session_token": "<session_token>" }  (ou header X-Session-Token)
 *   2) Forçar uma escola específica a logar novamente (tanto na _api quanto no /admin):
 *      { "id_atendimento": "32248", "scope": "all" }   // scope: "all" (padrão), "api" ou "admin"
 *   3) Forçar TODAS as escolas/usuários a logarem novamente:
 *      { "revoke_all": true, "scope": "all" }          // scope: "all" (padrão), "api" ou "admin"
 */

declare(strict_types=1);

require_once __DIR__ . '/config.php';

$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));

if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($method !== 'POST') {
    header('Allow: POST, OPTIONS');
    dkApiSendJson(405, [
        'success' => false,
        'code' => 'METHOD_NOT_ALLOWED',
        'error' => 'Método não permitido. Utilize POST.'
    ]);
}

dkApiVerifyKey();

$input = dkApiReadRequestBody();
$sessionToken = dkApiExtractSessionToken($input);

try {
    $revokedCount = dkApiRevokeSessions([
        'session_token' => $sessionToken,
        'session_id' => $input['session_id'] ?? '',
        'id_atendimento' => $input['id_atendimento'] ?? $input['id_escola'] ?? $input['id_cliente'] ?? '',
        'revoke_all' => $input['revoke_all'] ?? false,
        'scope' => $input['scope'] ?? 'all',
        'reason' => $input['reason'] ?? 'forced_relogin',
    ]);

    dkApiSendJson(200, [
        'success' => true,
        'revoked_count' => $revokedCount,
        'message' => 'Sessão(ões) encerrada(s) com sucesso. Novo login será exigido.'
    ]);
} catch (Throwable $err) {
    error_log('[DKChatBot _api/logout.php] Erro interno: ' . $err->getMessage());
    dkApiSendJson(500, [
        'success' => false,
        'code' => 'INTERNAL_ERROR',
        'error' => 'Erro interno ao encerrar a sessão.'
    ]);
}
