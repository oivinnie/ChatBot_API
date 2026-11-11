/**
 * DKSOFT Chatbot - Entrypoint do Servidor
 * Autor: Vinicius P Barbosa
 * Copyright © 2026.
 * É proibida a reprodução ou distribuição sem autorização.
 */

process.on('unhandledRejection', (reason, promise) => {
    const msg = reason && (reason.message || String(reason));
    if (msg && (msg.includes('detached Frame') || msg.includes('Execution context was destroyed') || msg.includes('Target closed') || msg.includes('Session closed'))) {
        return;
    }
    console.error('Rejeição não capturada em:', promise, 'razão:', reason);
});

process.on('uncaughtException', (err) => {
    console.error('Exceção não capturada lançada:', err);
});

const env = require('./src/config/env');
const app = require('./src/app');
const whatsappService = require('./src/services/whatsappService');

const PORT = env.port;

whatsappService.startWhatsAppForActiveSchools();

app.listen(PORT, () => {
    console.log(`Servidor rodando na porta ${PORT}`);
});
