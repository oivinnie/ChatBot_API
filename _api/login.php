<?php
/**
 * DKSOFT Chatbot - Endpoint externo de validação de login de escola
 * Pasta: _api/login.php
 *
 * Método: POST
 * Headers exigidos (um dos dois):
 *   X-API-Key: <LOGIN_API_KEY>
 *   Authorization: Bearer <LOGIN_API_KEY>
 *
 * Body (JSON ou form-urlencoded):
 *   {
 *     "id_atendimento": "32248",
 *     "cnpj": "00.000.000/0001-00"
 *   }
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

// 1. Autentica chave da API (X-API-Key ou Authorization: Bearer) e aplica rate limit por IP
dkApiVerifyKey();
dkApiEnforceRateLimit();

// 2. Lê payload JSON ou form-urlencoded
$rawBody = file_get_contents('php://input');
$input = [];
if (is_string($rawBody) && trim($rawBody) !== '') {
    $decoded = json_decode($rawBody, true);
    if (is_array($decoded)) {
        $input = $decoded;
    }
}
if (empty($input) && !empty($_POST)) {
    $input = $_POST;
}

$rawId = trim((string) ($input['id_atendimento'] ?? $input['id_escola'] ?? $input['id_cliente'] ?? ''));
$rawDoc = trim((string) ($input['cnpj'] ?? $input['cpf_cnpj'] ?? $input['documento'] ?? ''));

if ($rawId === '' || $rawDoc === '') {
    dkApiSendJson(400, [
        'success' => false,
        'code' => 'MISSING_FIELDS',
        'error' => 'ID da escola e CPF/CNPJ são obrigatórios.'
    ]);
}

if (!preg_match('/^\d{1,10}$/', $rawId)) {
    dkApiSendJson(400, [
        'success' => false,
        'code' => 'INVALID_SCHOOL_ID',
        'error' => 'ID da escola inválido.'
    ]);
}

$cleanInputDoc = preg_replace('/\D/', '', $rawDoc) ?? '';
if ($cleanInputDoc === '' || (strlen($cleanInputDoc) !== 11 && strlen($cleanInputDoc) !== 14)) {
    dkApiSendJson(400, [
        'success' => false,
        'code' => 'INVALID_DOCUMENT_FORMAT',
        'error' => 'CPF/CNPJ inválido.'
    ]);
}

try {
    $dkPdo = dkApiGetDksoftPdo();
    $stmt = $dkPdo->prepare(
        'SELECT id_cliente, nome, cnpj, situacao, dkzap_status, dkapp FROM TCLIENTES WHERE id_cliente = ?'
    );
    $stmt->execute([(int) $rawId]);
    $rows = $stmt->fetchAll();

    if (!$rows || count($rows) === 0) {
        dkApiSendJson(404, [
            'success' => false,
            'code' => 'NOT_FOUND',
            'error' => 'ID da escola não localizado.'
        ]);
    }

    $client = $rows[0];
    $situacao = strtoupper(trim((string) ($client['situacao'] ?? '')));
    if ($situacao !== 'A') {
        dkApiSendJson(403, [
            'success' => false,
            'code' => 'CB001',
            'error' => 'Licença inativa, não foi possível entrar. Entre em contato com o suporte. (Código CB001)'
        ]);
    }

    $dkzapStatus = trim((string) ($client['dkzap_status'] ?? ''));
    if (strtolower($dkzapStatus) !== 'ativo') {
        dkApiSendJson(403, [
            'success' => false,
            'code' => 'CB002',
            'error' => 'Licença local, não foi possível entrar. Entre em contato com o suporte. (Código CB002)'
        ]);
    }

    $dkapp = strtoupper(trim((string) ($client['dkapp'] ?? '')));
    if ($dkapp !== 'S') {
        dkApiSendJson(403, [
            'success' => false,
            'code' => 'CB003',
            'error' => 'DKEscolar Premium inativo, não foi possível entrar. Entre em contato com o suporte. (Código CB003)'
        ]);
    }

    $matchedClient = null;
    foreach ($rows as $row) {
        $rowDoc = preg_replace('/\D/', '', (string) ($row['cnpj'] ?? '')) ?? '';
        if ($rowDoc !== '' && hash_equals($rowDoc, $cleanInputDoc)) {
            $matchedClient = $row;
            break;
        }
    }

    if ($matchedClient === null) {
        dkApiSendJson(401, [
            'success' => false,
            'code' => 'INVALID_DOC',
            'error' => "CPF/CNPJ incorreto. Preencha como está no menu \"Configurações -> Dados da Empresa\" do DKSoft. \n\nSe tiver dúvidas, entre em contato com o suporte."
        ]);
    }

    $idCliente = (int) $matchedClient['id_cliente'];
    $nomeFantasia = trim((string) ($matchedClient['nome'] ?? ''));
    $cnpjOriginal = trim((string) ($matchedClient['cnpj'] ?? '')) ?: $cleanInputDoc;

    // Busca o hash já salvo em escola_configs (se disponível), ou gera o mesmo SHA-256 padrão do sistema
    $hash = null;
    $centralPdo = dkApiGetCentralPdoOptional();
    if ($centralPdo !== null) {
        try {
            $cStmt = $centralPdo->prepare('SELECT hash, franquia_id FROM escola_configs WHERE id_atendimento = ? LIMIT 1');
            $cStmt->execute([$idCliente]);
            $cRow = $cStmt->fetch();
            if ($cRow && !empty($cRow['hash'])) {
                $hash = trim((string) $cRow['hash']);
            }
        } catch (Throwable $centralErr) {
            // Ignora falha opcional no banco central do chatbot e usa cálculo determinístico
        }
    }

    if (!$hash) {
        $hash = hash('sha256', $idCliente . '_' . $nomeFantasia . '_' . $cleanInputDoc);
    }

    $sessionData = dkApiCreateSession($idCliente, $hash, [
        'origin' => 'api',
        'ttl_seconds' => $input['ttl_seconds'] ?? null,
        'revoke_previous' => !empty($input['revoke_previous']),
    ]);

    $schoolPayload = [
        'id_atendimento' => $idCliente,
        'id_cliente' => $idCliente,
        'nome_fantasia' => $nomeFantasia,
        'cnpj' => $cnpjOriginal,
        'situacao' => $situacao,
        'dkzap_status' => $dkzapStatus,
        'dkapp' => $dkapp,
        'hash' => $hash,
    ];

    dkApiSendJson(200, [
        'success' => true,
        'id_atendimento' => $idCliente,
        'nome_fantasia' => $nomeFantasia,
        'cnpj' => $cnpjOriginal,
        'hash' => $hash,
        'session_token' => $sessionData['token'],
        'session_id' => $sessionData['session_id'],
        'session_expires_at' => $sessionData['expires_at'],
        'session_ttl_seconds' => $sessionData['ttl_seconds'],
        'session' => $sessionData,
        'data' => $schoolPayload
    ]);
} catch (Throwable $err) {
    error_log('[DKChatBot _api/login.php] Erro interno: ' . $err->getMessage());
    dkApiSendJson(500, [
        'success' => false,
        'code' => 'INTERNAL_ERROR',
        'error' => 'Erro interno ao validar os dados da escola.'
    ]);
}
