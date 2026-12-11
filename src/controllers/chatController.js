/**
 * DKSOFT Chatbot - ChatController
 * Endpoints públicos de conversa e metadados do widget
 */

const schoolModel = require('../models/schoolModel');
const chatService = require('../services/chatService');
const env = require('../config/env');

async function handleChat(req, res) {
    const { sessionId, message, hash, isWhatsApp } = req.body || {};
    const { statusCode, payload } = await chatService.processIncomingMessage(sessionId, message, hash, {
        isWhatsApp: Boolean(isWhatsApp)
    });
    return res.status(statusCode).json(payload);
}

async function getInfo(req, res) {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const rawHash = req.query.i || req.query.hash;
    const hash = rawHash || (env.demoApiToken ? schoolModel.DEMO_SCHOOL_HASH : '');
    let emoji = '🤖';
    let theme = 'indigo';
    let title = 'Assistente';
    let id_atendimento = '';
    let nome_fantasia = '';
    const logo = null;

    try {
        const school = hash ? await schoolModel.getSchoolConfig(hash, { allowNumericId: false }) : null;
        if (rawHash && !school) {
            return res.status(404).json({
                error: 'SCHOOL_NOT_FOUND',
                message: 'Escola não encontrada.',
                blocked: true,
                blockedMessage: chatService.getOfflineMessage(emoji)
            });
        }

        if (school) {
            emoji = school.emoji || '🤖';
            theme = school.theme || 'indigo';
            id_atendimento = school.id_atendimento ? String(school.id_atendimento).trim() : '';
            nome_fantasia = school.nome_fantasia ? String(school.nome_fantasia).trim() : '';
            if (school.is_franchise && school.nome_franquia && school.nome_franquia.trim() !== '') {
                title = `Assistente ${school.nome_franquia.trim()}`;
            } else {
                title = `Assistente ${school.nome_exibicao || nome_fantasia}`;
            }
        }

        const configured = await chatService.isChatbotConfigured(school);
        const isBlocked = !configured;
        const finalBlockedMessage = !configured ? chatService.getOfflineMessage(emoji) : null;

        return res.json({
            title,
            emoji,
            theme,
            id_atendimento,
            nome_fantasia,
            is_demo: Boolean(school && school.is_demo),
            is_franchise: !!(school && school.is_franchise),
            nome_franquia: (school && school.nome_franquia) || '',
            logo,
            widget_position: school ? (school.widget_position || 'right') : 'right',
            widget_text: school ? (school.widget_text || 'Posso ajudar?') : 'Posso ajudar?',
            widget_width: 400,
            widget_height: 680,
            widget_side: 20,
            widget_bottom: 20,
            blocked: isBlocked,
            blockedMessage: finalBlockedMessage
        });
    } catch (err) {
        console.error('Erro no api/info:', err);
        return res.status(500).json({ error: 'Erro ao carregar informações.' });
    }
}

module.exports = {
    handleChat,
    getInfo
};
