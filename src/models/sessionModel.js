/**
 * DKSOFT Chatbot - SessionModel
 * Gerenciamento em memória das sessões de conversa e cache de opções do menu
 */

const schoolModel = require('./schoolModel');

const sessions = {};
const globalOptionsCache = {}; // schoolHash -> { data: options, timestamp: number }
const OPTIONS_CACHE_TTL = 10 * 60 * 1000; // 10 minutos

function getSession(sessionId) {
    return sessions[sessionId] || null;
}

function getOrCreateSession(sessionId, hash = null) {
    if (!sessions[sessionId]) {
        sessions[sessionId] = {
            step: 'WELCOME',
            intent: null,
            students: [],
            student: null,
            hash: hash || null
        };
    }
    return sessions[sessionId];
}

function deleteSession(sessionId) {
    delete sessions[sessionId];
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

async function clearOptionsCache(school, extraHash = null) {
    if (extraHash) delete globalOptionsCache[extraHash];
    if (!school) return;
    if (school.hash) delete globalOptionsCache[school.hash];
    if (school.id_atendimento) delete globalOptionsCache[String(school.id_atendimento)];
    if (school.franquia_id) {
        const peers = await schoolModel.getFranchisePeerIds(school.franquia_id);
        for (const r of peers) {
            if (r.hash) delete globalOptionsCache[r.hash];
            if (r.id_atendimento) delete globalOptionsCache[String(r.id_atendimento)];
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
    clearOptionsCache
};
