/**
 * DKSOFT Chatbot - AdminAuthService
 * Gerenciamento de sessões autenticadas e revogáveis (HMAC-SHA256 + persistência em MySQL auth_sessions)
 * Compartilhado entre o painel /admin (Node.js) e a pasta _api (PHP).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const dotenv = require('dotenv');
const env = require('../config/env');
const { getCentralPool } = require('../config/database');

const ADMIN_COOKIE_NAME = 'dk_admin_session';
const DEFAULT_SESSION_TTL_HOURS = 12;
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutos
const LOGIN_MAX_ATTEMPTS = 15;
const TOUCH_INTERVAL_MS = 60 * 1000; // Atualiza last_seen_at no máximo 1x por minuto por sessão

const loginAttempts = new Map();
const lastTouchBySession = new Map();
let sessionsTableReadyPromise = null;
let cachedApiEnvVars = null;

function getSessionTtlMs() {
    const rawHours = Number(process.env.ADMIN_SESSION_TTL_HOURS || DEFAULT_SESSION_TTL_HOURS);
    if (!Number.isFinite(rawHours) || rawHours <= 0) {
        return DEFAULT_SESSION_TTL_HOURS * 60 * 60 * 1000;
    }
    const clampedHours = Math.min(24 * 30, Math.max(0.05, rawHours));
    return Math.round(clampedHours * 60 * 60 * 1000);
}

function getLoginApiKeyFromEnv() {
    if (process.env.LOGIN_API_KEY && String(process.env.LOGIN_API_KEY).trim()) {
        return String(process.env.LOGIN_API_KEY).trim();
    }
    if (!cachedApiEnvVars) {
        cachedApiEnvVars = {};
        const apiEnvPath = path.join(env.ROOT_DIR, '_api', '.env');
        if (fs.existsSync(apiEnvPath)) {
            try {
                cachedApiEnvVars = dotenv.parse(fs.readFileSync(apiEnvPath, 'utf8')) || {};
            } catch (err) {
                cachedApiEnvVars = {};
            }
        }
    }
    return String(cachedApiEnvVars.LOGIN_API_KEY || '').trim();
}

function getAdminSecret() {
    const base = (process.env.ADMIN_SESSION_SECRET || '').trim()
        || (process.env.PORTAL_ALUNO_KEY || '').trim()
        || getLoginApiKeyFromEnv()
        || env.getRequiredEnv('PORTAL_ALUNO_KEY');
    return crypto.createHash('sha256').update(`dksoft_admin_session_v1:${base}`).digest();
}

function toBase64Url(input) {
    return Buffer.from(input)
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
}

function fromBase64Url(str) {
    let base64 = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4 !== 0) {
        base64 += '=';
    }
    return Buffer.from(base64, 'base64');
}

function hashTokenSha256(token) {
    return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

function formatMysqlDateTime(ms) {
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

async function ensureAuthSessionsTable() {
    if (sessionsTableReadyPromise) return sessionsTableReadyPromise;

    sessionsTableReadyPromise = (async () => {
        try {
            const pool = getCentralPool();
            await pool.execute(`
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
            `);
        } catch (err) {
            sessionsTableReadyPromise = null;
            throw err;
        }
    })();

    return sessionsTableReadyPromise;
}

function buildSessionTokenRecord({ id_atendimento, hash, origin = 'admin', ttlMs }) {
    const now = Date.now();
    const effectiveTtlMs = Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : getSessionTtlMs();
    const exp = now + effectiveTtlMs;
    const sessionId = crypto.randomBytes(16).toString('hex');

    const payload = {
        jti: sessionId,
        sid: String(id_atendimento),
        hash: String(hash),
        org: String(origin || 'admin'),
        iat: now,
        exp
    };
    const encodedPayload = toBase64Url(JSON.stringify(payload));
    const sig = crypto.createHmac('sha256', getAdminSecret()).update(encodedPayload).digest();
    const token = `${encodedPayload}.${toBase64Url(sig)}`;

    return {
        token,
        sessionId,
        tokenHash: hashTokenSha256(token),
        issuedAtMs: now,
        expiresAtMs: exp,
        ttlMs: effectiveTtlMs
    };
}

function createSessionToken({ id_atendimento, hash, origin = 'admin', ttlMs }) {
    return buildSessionTokenRecord({ id_atendimento, hash, origin, ttlMs }).token;
}

function verifySessionToken(token) {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;

    const [encodedPayload, encodedSig] = parts;
    if (!encodedPayload || !encodedSig) return null;

    try {
        const expectedSig = crypto.createHmac('sha256', getAdminSecret()).update(encodedPayload).digest();
        const providedSig = fromBase64Url(encodedSig);
        if (expectedSig.length !== providedSig.length || !crypto.timingSafeEqual(expectedSig, providedSig)) {
            return null;
        }

        const payload = JSON.parse(fromBase64Url(encodedPayload).toString('utf8'));
        if (!payload || !payload.jti || !payload.sid || !payload.hash || !payload.exp) {
            return null;
        }
        if (Date.now() > Number(payload.exp)) {
            return null;
        }
        return {
            jti: String(payload.jti),
            sid: String(payload.sid),
            hash: String(payload.hash),
            origin: String(payload.org || 'admin'),
            iat: Number(payload.iat || 0),
            exp: Number(payload.exp)
        };
    } catch (err) {
        return null;
    }
}

function parseCookies(req) {
    const header = (req && req.headers && req.headers.cookie) || '';
    const result = {};
    if (!header) return result;
    header.split(';').forEach(pair => {
        const idx = pair.indexOf('=');
        if (idx === -1) return;
        const name = pair.slice(0, idx).trim();
        const val = pair.slice(idx + 1).trim();
        if (name) {
            try {
                result[name] = decodeURIComponent(val);
            } catch (e) {
                result[name] = val;
            }
        }
    });
    return result;
}

function isHttpsRequest(req) {
    if (!req) return false;
    const proto = (req.headers && req.headers['x-forwarded-proto']) || '';
    return Boolean(req.secure || String(proto).split(',')[0].trim().toLowerCase() === 'https');
}

function setAdminSessionCookie(res, token, req, ttlMs) {
    const effectiveTtlMs = Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : getSessionTtlMs();
    const maxAgeSec = Math.floor(effectiveTtlMs / 1000);
    const parts = [
        `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        `Max-Age=${maxAgeSec}`
    ];
    if (isHttpsRequest(req)) {
        parts.push('Secure');
    }
    res.setHeader('Set-Cookie', parts.join('; '));
}

function clearAdminSessionCookie(res, req) {
    const parts = [
        `${ADMIN_COOKIE_NAME}=`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        'Max-Age=0'
    ];
    if (isHttpsRequest(req)) {
        parts.push('Secure');
    }
    res.setHeader('Set-Cookie', parts.join('; '));
}

function extractSessionToken(req) {
    const cookies = parseCookies(req);
    if (cookies[ADMIN_COOKIE_NAME]) {
        return cookies[ADMIN_COOKIE_NAME];
    }
    const headerSession = (req && req.headers && req.headers['x-session-token']) || '';
    if (headerSession) {
        return String(headerSession).trim();
    }
    const authHeader = (req && req.headers && req.headers.authorization) || '';
    if (authHeader.toLowerCase().startsWith('bearer ')) {
        return authHeader.slice(7).trim();
    }
    return '';
}

function hasSessionCookiePresent(req) {
    const cookies = parseCookies(req);
    return Boolean(cookies[ADMIN_COOKIE_NAME]);
}

async function issueAdminSession(req, res, {
    id_atendimento,
    hash,
    origin = 'admin',
    ttlMs,
    revokeCurrent = false,
    revokePreviousForSchool = false
}) {
    await ensureAuthSessionsTable();
    const pool = getCentralPool();

    if (revokeCurrent && req) {
        await revokeSessionByRequest(req, 'replaced').catch(() => {});
    }

    const singleSessionOnly = revokePreviousForSchool || String(process.env.ADMIN_SINGLE_SESSION || '').trim().toLowerCase() === 'true';
    if (singleSessionOnly) {
        await pool.execute(
            'UPDATE auth_sessions SET revoked = 1, revoked_reason = ? WHERE id_atendimento = ? AND origin = ? AND revoked = 0',
            ['new_login', parseInt(id_atendimento, 10), String(origin || 'admin')]
        );
    }

    const record = buildSessionTokenRecord({ id_atendimento, hash, origin, ttlMs });
    const ip = req ? String(req.ip || (req.connection && req.connection.remoteAddress) || '').slice(0, 64) : null;
    const ua = req && req.headers && req.headers['user-agent']
        ? String(req.headers['user-agent']).slice(0, 255)
        : null;

    await pool.execute(
        `INSERT INTO auth_sessions (
            session_id, token_hash, id_atendimento, school_hash, origin,
            ip_address, user_agent, revoked, created_at, last_seen_at, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, NOW(), NOW(), ?)`,
        [
            record.sessionId,
            record.tokenHash,
            parseInt(id_atendimento, 10),
            String(hash),
            String(origin || 'admin'),
            ip || null,
            ua || null,
            formatMysqlDateTime(record.expiresAtMs)
        ]
    );

    // Limpeza oportunista leve de sessões antigas já expiradas há mais de 2 dias
    if (Math.random() < 0.08) {
        pool.execute('DELETE FROM auth_sessions WHERE expires_at < DATE_SUB(NOW(), INTERVAL 2 DAY)').catch(() => {});
    }

    if (res) {
        setAdminSessionCookie(res, record.token, req, record.ttlMs);
    }

    return {
        token: record.token,
        session_id: record.sessionId,
        expires_at: new Date(record.expiresAtMs).toISOString(),
        ttl_seconds: Math.floor(record.ttlMs / 1000)
    };
}

async function verifyActiveSession(req) {
    const hadCookie = hasSessionCookiePresent(req);
    const token = extractSessionToken(req);
    if (!token) {
        return { valid: false, hadCookie, reason: 'NO_TOKEN' };
    }

    const parsed = verifySessionToken(token);
    if (!parsed) {
        return { valid: false, hadCookie, reason: 'INVALID_OR_EXPIRED_TOKEN' };
    }

    try {
        await ensureAuthSessionsTable();
        const pool = getCentralPool();
        const tokenHash = hashTokenSha256(token);
        const [rows] = await pool.execute(
            `SELECT session_id, id_atendimento, school_hash, origin, revoked,
                    (expires_at <= NOW()) AS is_expired, expires_at
             FROM auth_sessions
             WHERE session_id = ? AND token_hash = ?
             LIMIT 1`,
            [parsed.jti, tokenHash]
        );

        if (!rows || rows.length === 0) {
            return { valid: false, hadCookie, reason: 'SESSION_NOT_FOUND' };
        }

        const row = rows[0];
        if (Number(row.revoked) === 1) {
            lastTouchBySession.delete(parsed.jti);
            return { valid: false, hadCookie, reason: 'SESSION_REVOKED' };
        }
        if (Number(row.is_expired) === 1) {
            lastTouchBySession.delete(parsed.jti);
            return { valid: false, hadCookie, reason: 'SESSION_EXPIRED' };
        }

        const now = Date.now();
        const lastTouch = lastTouchBySession.get(parsed.jti) || 0;
        if (now - lastTouch >= TOUCH_INTERVAL_MS) {
            lastTouchBySession.set(parsed.jti, now);
            if (lastTouchBySession.size > 5000) {
                lastTouchBySession.clear();
            }
            pool.execute('UPDATE auth_sessions SET last_seen_at = NOW() WHERE session_id = ?', [parsed.jti]).catch(() => {});
        }

        return {
            valid: true,
            hadCookie,
            session: {
                jti: String(row.session_id),
                sid: String(row.id_atendimento),
                hash: String(row.school_hash),
                origin: String(row.origin || parsed.origin || 'admin'),
                expiresAt: row.expires_at
            }
        };
    } catch (err) {
        console.error('[AdminAuthService] Erro ao validar sessão no banco:', err.message);
        return { valid: false, hadCookie, reason: 'SESSION_CHECK_ERROR' };
    }
}

async function revokeSessionByRequest(req, reason = 'logout') {
    const token = extractSessionToken(req);
    if (!token) return 0;
    const parsed = verifySessionToken(token);
    const tokenHash = hashTokenSha256(token);

    await ensureAuthSessionsTable();
    const pool = getCentralPool();
    if (parsed && parsed.jti) {
        lastTouchBySession.delete(parsed.jti);
        const [res] = await pool.execute(
            'UPDATE auth_sessions SET revoked = 1, revoked_reason = ? WHERE (session_id = ? OR token_hash = ?) AND revoked = 0',
            [String(reason || 'logout').slice(0, 100), parsed.jti, tokenHash]
        );
        return (res && res.affectedRows) || 0;
    }

    const [res] = await pool.execute(
        'UPDATE auth_sessions SET revoked = 1, revoked_reason = ? WHERE token_hash = ? AND revoked = 0',
        [String(reason || 'logout').slice(0, 100), tokenHash]
    );
    return (res && res.affectedRows) || 0;
}

async function revokeSessions({
    sessionId = '',
    sessionToken = '',
    idAtendimento = null,
    scope = 'all',
    revokeAll = false,
    reason = 'forced_relogin'
} = {}) {
    await ensureAuthSessionsTable();
    const pool = getCentralPool();
    const cleanReason = String(reason || 'forced_relogin').slice(0, 100);
    const normalizedScope = ['admin', 'api', 'all'].includes(String(scope || 'all').toLowerCase())
        ? String(scope || 'all').toLowerCase()
        : 'all';

    if (sessionToken) {
        const th = hashTokenSha256(sessionToken);
        const parsed = verifySessionToken(sessionToken);
        if (parsed && parsed.jti) lastTouchBySession.delete(parsed.jti);
        const [res] = await pool.execute(
            'UPDATE auth_sessions SET revoked = 1, revoked_reason = ? WHERE token_hash = ? AND revoked = 0',
            [cleanReason, th]
        );
        return { revokedCount: (res && res.affectedRows) || 0 };
    }

    if (sessionId) {
        lastTouchBySession.delete(String(sessionId));
        const [res] = await pool.execute(
            'UPDATE auth_sessions SET revoked = 1, revoked_reason = ? WHERE session_id = ? AND revoked = 0',
            [cleanReason, String(sessionId).trim()]
        );
        return { revokedCount: (res && res.affectedRows) || 0 };
    }

    if (idAtendimento !== null && idAtendimento !== undefined && String(idAtendimento).trim() !== '') {
        const schoolIdInt = parseInt(idAtendimento, 10);
        if (Number.isNaN(schoolIdInt)) {
            throw new Error('id_atendimento inválido.');
        }
        let sql = 'UPDATE auth_sessions SET revoked = 1, revoked_reason = ? WHERE id_atendimento = ? AND revoked = 0';
        const params = [cleanReason, schoolIdInt];
        if (normalizedScope !== 'all') {
            sql += ' AND origin = ?';
            params.push(normalizedScope);
        }
        const [res] = await pool.execute(sql, params);
        return { revokedCount: (res && res.affectedRows) || 0 };
    }

    if (revokeAll === true) {
        lastTouchBySession.clear();
        let sql = 'UPDATE auth_sessions SET revoked = 1, revoked_reason = ? WHERE revoked = 0';
        const params = [cleanReason];
        if (normalizedScope !== 'all') {
            sql += ' AND origin = ?';
            params.push(normalizedScope);
        }
        const [res] = await pool.execute(sql, params);
        return { revokedCount: (res && res.affectedRows) || 0 };
    }

    throw new Error('Informe session_token, session_id, id_atendimento ou revoke_all=true para revogar sessões.');
}

async function requireAdminSession(req, res, next) {
    const check = await verifyActiveSession(req);
    if (!check.valid || !check.session) {
        if (check.hadCookie) {
            clearAdminSessionCookie(res, req);
        }
        return res.status(401).json({
            success: false,
            error: 'AUTH_REQUIRED',
            code: check.reason || 'AUTH_REQUIRED',
            relogin_required: true,
            message: 'Sessão expirada ou encerrada. Faça login novamente.'
        });
    }

    const session = check.session;
    const requestedHash = (
        (req.query && (req.query.i || req.query.hash)) ||
        (req.body && (req.body.i || req.body.hash)) ||
        ''
    ).toString().trim();

    if (requestedHash && requestedHash !== session.hash) {
        return res.status(403).json({
            success: false,
            error: 'FORBIDDEN',
            message: 'Acesso não autorizado para esta escola.'
        });
    }

    req.adminSession = session;
    next();
}

function requireLoginApiKey(req, res, next) {
    const expectedKey = getLoginApiKeyFromEnv();
    if (!expectedKey) {
        return res.status(500).json({
            success: false,
            code: 'API_KEY_NOT_CONFIGURED',
            error: 'LOGIN_API_KEY não está configurada no servidor.'
        });
    }

    let provided = String((req.headers && req.headers['x-api-key']) || '').trim();
    if (!provided) {
        const authHeader = String((req.headers && req.headers.authorization) || '').trim();
        if (authHeader.toLowerCase().startsWith('bearer ')) {
            provided = authHeader.slice(7).trim();
        }
    }

    const expBuf = Buffer.from(expectedKey, 'utf8');
    const provBuf = Buffer.from(provided, 'utf8');
    if (!provided || expBuf.length !== provBuf.length || !crypto.timingSafeEqual(expBuf, provBuf)) {
        return res.status(401).json({
            success: false,
            code: 'UNAUTHORIZED',
            error: 'Chave de API ausente ou inválida.'
        });
    }

    next();
}

function loginRateLimiter(req, res, next) {
    const now = Date.now();
    const ip = (req.ip || (req.connection && req.connection.remoteAddress) || 'unknown').toString();

    if (loginAttempts.size > 2000) {
        for (const [k, entry] of loginAttempts.entries()) {
            if (now - entry.windowStart > LOGIN_WINDOW_MS) {
                loginAttempts.delete(k);
            }
        }
    }

    const record = loginAttempts.get(ip);
    if (!record || (now - record.windowStart > LOGIN_WINDOW_MS)) {
        loginAttempts.set(ip, { count: 1, windowStart: now });
        return next();
    }

    if (record.count >= LOGIN_MAX_ATTEMPTS) {
        return res.status(429).json({
            success: false,
            error: 'Muitas tentativas de acesso. Aguarde alguns minutos e tente novamente.'
        });
    }

    record.count += 1;
    next();
}

module.exports = {
    ADMIN_COOKIE_NAME,
    ensureAuthSessionsTable,
    createSessionToken,
    verifySessionToken,
    verifyActiveSession,
    issueAdminSession,
    revokeSessionByRequest,
    revokeSessions,
    extractSessionToken,
    setAdminSessionCookie,
    clearAdminSessionCookie,
    requireAdminSession,
    requireLoginApiKey,
    loginRateLimiter
};
