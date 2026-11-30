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

async function pairByPhone(req, res) {
    const hash = (req.adminSession && req.adminSession.hash) || (req.body && req.body.hash);
    const phone = req.body && req.body.phone;
    if (!hash) {
        return res.status(400).json({ success: false, error: 'O código da escola é obrigatório. Entre novamente pelo painel admin.' });
    }
    if (!phone) {
        return res.status(400).json({ success: false, error: 'Informe o número do WhatsApp com DDD.' });
    }

    try {
        const result = await whatsappService.requestPairing(hash, phone);
        return res.json({
            success: true,
            status: result.status,
            pairingCode: result.pairingCode
        });
    } catch (err) {
        console.error('Erro ao gerar código de pareamento:', err);
        return res.status(400).json({
            success: false,
            error: err.message || 'Falha ao gerar o código de pareamento.'
        });
    }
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
    pairByPhone,
    disconnect
};
