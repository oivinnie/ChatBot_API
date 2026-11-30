/**
 * DKSOFT Chatbot - WhatsAppController
 * Endpoints de status, QR Code e desconexão do WhatsApp
 */

const whatsappService = require('../services/whatsappService');

async function getStatus(req, res) {
    const hash = (req.adminSession && req.adminSession.hash) || req.query.i || req.query.hash;
    if (!hash) {
        return res.status(400).json({ error: 'O hash da escola é obrigatório.' });
    }

    const shouldInit = req.query.init === 'true';
    const data = await whatsappService.getStatusInfo(hash, shouldInit);
    return res.json(data);
}

async function disconnect(req, res) {
    const hash = (req.adminSession && req.adminSession.hash) || (req.body && req.body.hash);
    if (!hash) {
        return res.status(400).json({ error: 'O código da escola é obrigatório. Entre novamente pelo painel admin.' });
    }

    await whatsappService.disconnect(hash);
    return res.json({ success: true, message: 'WhatsApp desconectado com sucesso!' });
}

module.exports = {
    getStatus,
    disconnect
};
