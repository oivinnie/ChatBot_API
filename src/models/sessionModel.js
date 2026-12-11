/**
 * DKSOFT Chatbot - SessionModel
 * Gerenciamento em memória das sessões de conversa e cache de opções do menu
 */

const schoolModel = require('./schoolModel');

const sessions = {};
const globalOptionsCache = {}; // schoolHash -> { data: options, timestamp: number }
const OPTIONS_CACHE_TTL = 10 * 60 * 1000; // 10 minutos
const SESSION_TTL = 60 * 60 * 1000; // 1 hora de inatividade
const CLEANUP_INTERVAL = 15 * 60 * 1000; // a cada 15 minutos

function getSession(sessionId) {
    const session = sessions[sessionId] || null;
    if (session) {
        session.lastActivity = Date.now();
    }
    return session;
}

function getOrCreateSession(sessionId, hash = null) {
    if (!sessions[sessionId]) {
        sessions[sessionId] = {
            step: 'WELCOME',
            intent: null,
            students: [],
            student: null,
            hash: hash || null,
            lastActivity: Date.now()
        };
    } else {
        sessions[sessionId].lastActivity = Date.now();
    }
    return sessions[sessionId];
}

function deleteSession(sessionId) {
    delete sessions[sessionId];
}

function cleanExpiredSessions() {
    const now = Date.now();
    let expiredCount = 0;
    for (const [id, session] of Object.entries(sessions)) {
        const lastAct = session.lastActivity || 0;
        if (!lastAct || (now - lastAct > SESSION_TTL)) {
            delete sessions[id];
            expiredCount++;
        }
    }
    if (expiredCount > 0) {
        console.log(`[SessionModel] Limpeza de memória: ${expiredCount} sessões inativas removidas. Restantes ativas: ${Object.keys(sessions).length}`);
    }
}

// Inicia timer periódico desatrelado do loop de encerramento do processo
const cleanupTimer = setInterval(cleanExpiredSessions, CLEANUP_INTERVAL);
if (typeof cleanupTimer.unref === 'function') {
    cleanupTimer.unref();
}

function resetTransientFlow(session) {
    if (!session) return;
    delete session.matchingStudents;
    delete session.matchingSchools;
    delete session.franchiseSchools;
    delete session.cadastroCourses;
    delete session.selectedCadastroCourse;
    delete session.allCadastroSchools;
    delete session.cadastroIncompleteCourses;
    delete session.atendenteSchools;
    delete session.availableOptions;
}

function getCachedOptions(hash) {
    const cached = globalOptionsCache[hash];
    if (cached && (Date.now() - cached.timestamp < OPTIONS_CACHE_TTL)) {
        return cached.data;
    }
    return null;
}

function setCachedOptions(hash, options) {
    globalOptionsCache[hash] = { data: options, timestamp: Date.now() };
}

async function collectSchoolKeys(school, extraHash = null) {
    const keys = new Set();
    if (extraHash) keys.add(String(extraHash));
    if (school) {
        if (school.hash) keys.add(String(school.hash));
        if (school.id_atendimento) keys.add(String(school.id_atendimento));
        if (school.franquia_id) {
            const peers = await schoolModel.getFranchisePeerIds(school.franquia_id);
            for (const r of peers) {
                if (r.hash) keys.add(String(r.hash));
                if (r.id_atendimento) keys.add(String(r.id_atendimento));
            }
        }
    }
    return keys;
}

async function clearOptionsCache(school, extraHash = null) {
    const keys = await collectSchoolKeys(school, extraHash);
    for (const key of keys) {
        delete globalOptionsCache[key];
    }
}

async function clearSchoolSessions(school, extraHash = null) {
    const keys = await collectSchoolKeys(school, extraHash);
    if (keys.size === 0) return;

    for (const [sessionId, session] of Object.entries(sessions)) {
        if (!session) continue;
        const sessionHash = session.hash ? String(session.hash) : '';
        const targetHash = session.targetSchoolHash ? String(session.targetSchoolHash) : '';
        if ((sessionHash && keys.has(sessionHash)) || (targetHash && keys.has(targetHash))) {
            delete sessions[sessionId];
        }
    }
}

module.exports = {
    sessions,
    getSession,
    getOrCreateSession,
    deleteSession,
    resetTransientFlow,
    getCachedOptions,
    setCachedOptions,
    clearOptionsCache,
    clearSchoolSessions,
    cleanExpiredSessions,
    SESSION_TTL
};
