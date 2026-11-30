/**
 * DKSOFT Chatbot - AdminAuthService
 * Sessão autenticada (HMAC-SHA256 em cookie HttpOnly) e rate limiting para o painel admin
 */

const crypto = require('crypto');
const { getRequiredEnv } = require('../config/env');

const ADMIN_COOKIE_NAME = 'dk_admin_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutos
const LOGIN_MAX_ATTEMPTS = 15;

const loginAttempts = new Map();

function getAdminSecret() {
    const base = (process.env.ADMIN_SESSION_SECRET || '').trim() || getRequiredEnv('PORTAL_ALUNO_KEY');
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

function createSessionToken({ id_atendimento, hash }) {
    const now = Date.now();
    const payload = {
        sid: String(id_atendimento),
        hash: String(hash),
        iat: now,
        exp: now + SESSION_TTL_MS
    };
    const encodedPayload = toBase64Url(JSON.stringify(payload));
    const sig = crypto.createHmac('sha256', getAdminSecret()).update(encodedPayload).digest();
    return `${encodedPayload}.${toBase64Url(sig)}`;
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
        if (!payload || !payload.sid || !payload.hash || !payload.exp) {
            return null;
        }
        if (Date.now() > Number(payload.exp)) {
            return null;
        }
        return {
            sid: String(payload.sid),
            hash: String(payload.hash)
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

function setAdminSessionCookie(res, token, req) {
    const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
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
    const authHeader = (req && req.headers && req.headers.authorization) || '';
    if (authHeader.toLowerCase().startsWith('bearer ')) {
        return authHeader.slice(7).trim();
    }
    return '';
}

function requireAdminSession(req, res, next) {
    const token = extractSessionToken(req);
    const session = verifySessionToken(token);
    if (!session) {
        return res.status(401).json({
            success: false,
            error: 'AUTH_REQUIRED',
            message: 'Sessão expirada ou não autenticada. Faça login novamente.'
        });
    }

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
    createSessionToken,
    verifySessionToken,
    extractSessionToken,
    setAdminSessionCookie,
    clearAdminSessionCookie,
    requireAdminSession,
    loginRateLimiter
};
