/**
 * DKSOFT Chatbot - WhatsAppService
 * Gerenciamento multi-tenant de conexões WhatsApp via @whiskeysockets/baileys
 */

const fs = require('fs');
const path = require('path');
const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore,
    Browsers
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const qrcode = require('qrcode');

const env = require('../config/env');
const schoolModel = require('../models/schoolModel');
const sessionModel = require('../models/sessionModel');
const chatService = require('./chatService');

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const logger = pino({ level: 'silent' });

const sendQueues = {};
const whatsappClients = {};
const whatsappStatuses = {}; // hash -> status
const whatsappQrData = {}; // hash -> qrData
const whatsappPairingCodes = {}; // hash -> pairingCode
const whatsappPairingErrors = {}; // hash -> error message
const isInitializingWhatsApp = {}; // hash -> boolean
const whatsappManualInitRequested = {}; // hash -> boolean
const sendingAutomatedFor = new Set(); // recipientId
const clientInitTime = {}; // hash -> timestamp
const reconnectTimers = {}; // hash -> timeoutId
const initTokens = {}; // hash -> number (incrementado para invalidar inicializações canceladas)

function queueSendMessage(schoolHash, fn) {
    if (!sendQueues[schoolHash]) {
        sendQueues[schoolHash] = Promise.resolve();
    }
    const next = sendQueues[schoolHash].then(async () => {
        return await fn();
    }).catch(() => {});

    sendQueues[schoolHash] = next;
    return next;
}

/**
 * Simula comportamento humano de digitação e pausa (anti-banimento):
 * 1. Envia status 'composing' (digitando...)
 * 2. Aguarda um tempo proporcional ao tamanho do texto + variação randômica
 * 3. Envia status 'paused' (parou de digitar)
 * 4. Pequeno respiro antes de despachar o balão de mensagem
 */
async function simulateHumanTyping(sock, remoteJid, text) {
    if (!sock || !remoteJid) return;
    try {
        if (typeof sock.sendPresenceUpdate === 'function') {
            await sock.sendPresenceUpdate('composing', remoteJid).catch(() => {});
        }

        const textLen = (text && typeof text === 'string') ? text.length : 20;
        // Tempo base entre 1.2s e 3.2s proporcional ao texto
        const baseMs = Math.min(3200, Math.max(1200, Math.floor(textLen * 18)));
        const jitter = Math.floor(Math.random() * 800); // 0 a 800ms
        const typingDuration = baseMs + jitter;

        await delay(typingDuration);

        if (typeof sock.sendPresenceUpdate === 'function') {
            await sock.sendPresenceUpdate('paused', remoteJid).catch(() => {});
        }

        // Pequena pausa natural após parar de digitar e antes de enviar
        await delay(250 + Math.floor(Math.random() * 250));
    } catch (err) {
        // Falhas de presença (ex: oscilação temporária) não devem bloquear o envio
    }
}

function scheduleAutoReconnect(schoolHash, delayMs = 5000) {
    if (reconnectTimers[schoolHash]) {
        clearTimeout(reconnectTimers[schoolHash]);
        reconnectTimers[schoolHash] = null;
    }
    // Adiciona jitter aleatório (0 a 3000ms) para evitar picos simultâneos em massa
    const jitter = Math.floor(Math.random() * 3000);
    const effectiveDelay = delayMs + jitter;

    console.warn(`[WhatsApp - ${schoolHash}] Agendando reconexão automática em ${(effectiveDelay / 1000).toFixed(1)}s...`);
    reconnectTimers[schoolHash] = setTimeout(async () => {
        reconnectTimers[schoolHash] = null;
        try {
            isInitializingWhatsApp[schoolHash] = false;
            const freshConfig = await schoolModel.getSchoolConfig(schoolHash);
            if (freshConfig) {
                await initWhatsApp(schoolHash, freshConfig);
            }
        } catch (reconErr) {
            console.error(`[WhatsApp - ${schoolHash}] Falha na reconexão automática:`, reconErr.message);
            isInitializingWhatsApp[schoolHash] = false;
        }
    }, effectiveDelay);
}

async function cleanSessionFolder(schoolHash) {
    const sessionPath = path.join(env.ROOT_DIR, '.baileys_auth', `session_${schoolHash}`);
    const oldSessionPath = path.join(env.ROOT_DIR, '.wwebjs_auth', `session-dk_chatbot_session_${schoolHash}`);
    try {
        if (fs.existsSync(sessionPath)) {
            console.log(`Limpando pasta de sessão do WhatsApp (Baileys) para a escola ${schoolHash}...`);
            fs.rmSync(sessionPath, { recursive: true, force: true });
        }
        if (fs.existsSync(oldSessionPath)) {
            fs.rmSync(oldSessionPath, { recursive: true, force: true });
        }
    } catch (err) {
        console.error(`Erro ao limpar pasta de sessão para a escola ${schoolHash}:`, err.message);
    }
}

async function destroyWhatsAppClient(schoolHash) {
    if (reconnectTimers[schoolHash]) {
        clearTimeout(reconnectTimers[schoolHash]);
        reconnectTimers[schoolHash] = null;
    }
    const client = whatsappClients[schoolHash];
    if (client) {
        console.log(`[${schoolHash}] Encerrando conexão do WhatsApp (Baileys)...`);
        try {
            if (client.ev) {
                client.ev.removeAllListeners('connection.update');
                client.ev.removeAllListeners('messages.upsert');
                client.ev.removeAllListeners('creds.update');
            }
            if (typeof client.end === 'function') {
                client.end(undefined);
            }
        } catch (err) {
            console.error(`[${schoolHash}] Erro ao destruir cliente Baileys:`, err);
        }
        delete whatsappClients[schoolHash];
    }
    isInitializingWhatsApp[schoolHash] = false;
}

async function initWhatsApp(schoolHash, schoolConfig, options = {}) {
    const pairingPhone = options && options.pairingPhone ? String(options.pairingPhone).replace(/\D/g, '') : '';

    if (isInitializingWhatsApp[schoolHash]) {
        console.log(`[${schoolConfig.nome_fantasia || schoolHash}] WhatsApp Client (Baileys) já está inicializando, ignorando.`);
        return;
    }
    isInitializingWhatsApp[schoolHash] = true;

    await destroyWhatsAppClient(schoolHash);
    isInitializingWhatsApp[schoolHash] = true;
    const currentInitToken = (initTokens[schoolHash] || 0) + 1;
    initTokens[schoolHash] = currentInitToken;

    console.log(`[${schoolConfig.nome_fantasia || schoolHash}] Inicializando WhatsApp Client (Baileys WebSocket)...`);
    whatsappStatuses[schoolHash] = 'INITIALIZING';
    whatsappQrData[schoolHash] = null;
    whatsappPairingCodes[schoolHash] = null;
    whatsappPairingErrors[schoolHash] = null;

    try {
        const sessionDir = path.join(env.ROOT_DIR, '.baileys_auth', `session_${schoolHash}`);
        if (!fs.existsSync(sessionDir)) {
            fs.mkdirSync(sessionDir, { recursive: true });
        }

        const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
        const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: [2, 3000, 1017531287] }));

        if (initTokens[schoolHash] !== currentInitToken) {
            return;
        }

        const browserTuple = pairingPhone
            ? ((Browsers && typeof Browsers.macOS === 'function')
                ? Browsers.macOS('Chrome')
                : ['Mac OS', 'Chrome', '14.4.1'])
            : ['DK Chatbot', 'Chrome', '1.0.0'];

        const sock = makeWASocket({
            version,
            logger,
            printQRInTerminal: false,
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, logger)
            },
            browser: browserTuple,
            generateHighQualityLinkPreview: true,
            markOnlineOnConnect: true
        });

        let pairingCodeRequested = false;

        sock.ev.on('creds.update', saveCreds);

        sock.ev.on('connection.update', async (update) => {
            if (initTokens[schoolHash] !== currentInitToken) return;
            const { connection, lastDisconnect, qr } = update;

            if (qr) {
                console.log(`[${schoolConfig.nome_fantasia || schoolHash}] QR Code recebido para WhatsApp (Baileys).`);

                const isManual = whatsappManualInitRequested[schoolHash] === true;
                if (!isManual) {
                    console.log(`[${schoolConfig.nome_fantasia || schoolHash}] Sessão expirada/inválida detectada no startup. Encerrando soquete para poupar recursos...`);
                    whatsappStatuses[schoolHash] = 'DISCONNECTED';
                    whatsappQrData[schoolHash] = null;
                    whatsappPairingCodes[schoolHash] = null;
                    isInitializingWhatsApp[schoolHash] = false;

                    setTimeout(async () => {
                        try {
                            await destroyWhatsAppClient(schoolHash);
                            await cleanSessionFolder(schoolHash);
                        } catch (destroyErr) {
                            console.error(`[${schoolHash}] Erro ao destruir cliente zumbi do startup:`, destroyErr.message);
                        }
                    }, 1000);
                    return;
                }

                if (pairingPhone) {
                    if (!pairingCodeRequested && !sock.authState.creds.registered) {
                        pairingCodeRequested = true;
                        await delay(1000);
                        try {
                            const rawCode = await sock.requestPairingCode(pairingPhone);
                            const cleanCode = String(rawCode || '').trim().toUpperCase();
                            const formattedCode = (cleanCode.length === 8 && !cleanCode.includes('-'))
                                ? `${cleanCode.slice(0, 4)}-${cleanCode.slice(4)}`
                                : cleanCode;
                            whatsappPairingCodes[schoolHash] = formattedCode;
                            whatsappPairingErrors[schoolHash] = null;
                            whatsappStatuses[schoolHash] = 'PAIRING_READY';
                            console.log(`[${schoolConfig.nome_fantasia || schoolHash}] Código de pareamento gerado para WhatsApp.`);
                        } catch (pairErr) {
                            console.error(`[${schoolConfig.nome_fantasia || schoolHash}] Erro ao gerar código de pareamento:`, pairErr);
                            whatsappPairingCodes[schoolHash] = null;
                            whatsappPairingErrors[schoolHash] = pairErr.message || 'Não foi possível gerar o código de pareamento.';
                            whatsappStatuses[schoolHash] = 'DISCONNECTED';
                            isInitializingWhatsApp[schoolHash] = false;
                            await destroyWhatsAppClient(schoolHash);
                            await cleanSessionFolder(schoolHash);
                        }
                    }
                    return;
                }

                try {
                    whatsappQrData[schoolHash] = await qrcode.toDataURL(qr);
                    whatsappStatuses[schoolHash] = 'QR_READY';
                } catch (err) {
                    console.error(`[${schoolConfig.nome_fantasia || schoolHash}] Erro ao gerar QR Code:`, err);
                }
            }

            if (connection === 'open') {
                console.log(`[${schoolConfig.nome_fantasia || schoolHash}] WhatsApp Client (Baileys) conectado e pronto!`);
                whatsappStatuses[schoolHash] = 'CONNECTED';
                whatsappQrData[schoolHash] = null;
                whatsappPairingCodes[schoolHash] = null;
                whatsappPairingErrors[schoolHash] = null;
                isInitializingWhatsApp[schoolHash] = false;
                whatsappManualInitRequested[schoolHash] = false;
                clientInitTime[schoolHash] = Date.now();
            } else if (connection === 'close') {
                const statusCode = lastDisconnect?.error?.output?.statusCode;
                const isRestartRequired = statusCode === DisconnectReason.restartRequired;
                const isRegistered = Boolean(sock.authState && sock.authState.creds && sock.authState.creds.registered);
                const shouldReconnect = statusCode !== DisconnectReason.loggedOut && (isRegistered || isRestartRequired);
                console.log(`[${schoolConfig.nome_fantasia || schoolHash}] Conexão WhatsApp encerrada (código ${statusCode || 'desconhecido'}). Reconectar: ${shouldReconnect}`);

                whatsappStatuses[schoolHash] = 'DISCONNECTED';
                whatsappQrData[schoolHash] = null;
                whatsappPairingCodes[schoolHash] = null;

                await destroyWhatsAppClient(schoolHash);

                if (shouldReconnect) {
                    scheduleAutoReconnect(schoolHash, isRestartRequired ? 1000 : 5000);
                } else {
                    console.warn(`[WhatsApp - ${schoolHash}] Sessão encerrada (LOGOUT ou pareamento cancelado). Limpando pasta de sessão...`);
                    whatsappManualInitRequested[schoolHash] = false;
                    await cleanSessionFolder(schoolHash);
                    isInitializingWhatsApp[schoolHash] = false;
                }
            }
        });

        sock.ev.on('messages.upsert', async (m) => {
            if (m.type !== 'notify') return;

            for (const msg of m.messages) {
                if (!msg.message || msg.key.fromMe) continue;
                if (msg.key.remoteJid?.endsWith('@g.us') || msg.key.remoteJid === 'status@broadcast') continue;

                const text = (
                    msg.message.conversation ||
                    msg.message.extendedTextMessage?.text ||
                    msg.message.imageMessage?.caption ||
                    msg.message.videoMessage?.caption ||
                    ''
                ).trim();

                if (!text) continue;

                const remoteJid = msg.key.remoteJid;

                // Marca a mensagem recebida como visualizada antes de responder
                try {
                    if (typeof sock.readMessages === 'function' && msg.key) {
                        await sock.readMessages([msg.key]).catch(() => {});
                    }
                } catch (readErr) {}

                try {
                    const school = await schoolModel.getSchoolConfig(schoolHash);
                    const configured = await chatService.isChatbotConfigured(school);
                    if (!configured) {
                        if (!sessionModel.getSession(remoteJid)) {
                            sessionModel.sessions[remoteJid] = { step: 'UNCONFIGURED_BLOCKED', blockedNotified: true, lastActivity: Date.now() };
                            const offlineMsg = chatService.getOfflineMessage((school && school.emoji) || '🤖');
                            sendingAutomatedFor.add(remoteJid);
                            try {
                                await queueSendMessage(schoolHash, async () => {
                                    await simulateHumanTyping(sock, remoteJid, offlineMsg);
                                    await sock.sendMessage(remoteJid, { text: offlineMsg });
                                });
                            } finally {
                                setTimeout(() => sendingAutomatedFor.delete(remoteJid), 2000);
                            }
                        }
                        console.log(`[WhatsApp - ${schoolHash}] Chatbot sem configuração para ${remoteJid}.`);
                        return;
                    }
                    const currentSession = sessionModel.getSession(remoteJid);
                    if (currentSession && currentSession.step === 'UNCONFIGURED_BLOCKED') {
                        sessionModel.deleteSession(remoteJid);
                    }
                } catch (cfgErr) {
                    console.error(`[WhatsApp - ${schoolHash}] Erro ao verificar configuração no messages.upsert:`, cfgErr.message);
                }

                console.log(`[${schoolConfig.nome_fantasia || schoolHash}] Mensagem de WhatsApp (Baileys) de ${remoteJid}: "${text}"`);

                const isFirstMessage = !sessionModel.getSession(remoteJid);
                const messageToSend = isFirstMessage ? 'menu' : text;

                const { payload } = await chatService.processIncomingMessage(remoteJid, messageToSend, schoolHash, { isWhatsApp: true });

                if (payload && payload.response) {
                    sendingAutomatedFor.add(remoteJid);
                    try {
                        await queueSendMessage(schoolHash, async () => {
                            const messagesToSend = Array.isArray(payload.response) ? payload.response : [payload.response];
                            for (let i = 0; i < messagesToSend.length; i++) {
                                const textPart = messagesToSend[i];
                                if (textPart && textPart.trim()) {
                                    await simulateHumanTyping(sock, remoteJid, textPart.trim());
                                    await sock.sendMessage(remoteJid, { text: textPart.trim() });
                                    if (i < messagesToSend.length - 1) {
                                        await delay(600 + Math.floor(Math.random() * 400));
                                    }
                                }
                            }
                        });
                    } catch (sendErr) {
                        console.error(`[${schoolConfig.nome_fantasia || schoolHash}] Erro ao enviar mensagem no Baileys para ${remoteJid}:`, sendErr.message);
                    } finally {
                        setTimeout(() => {
                            sendingAutomatedFor.delete(remoteJid);
                        }, 2000);
                    }
                }
            }
        });

        whatsappClients[schoolHash] = sock;
    } catch (err) {
        console.error(`[${schoolConfig.nome_fantasia || schoolHash}] Erro ao inicializar Baileys:`, err);
        whatsappStatuses[schoolHash] = 'DISCONNECTED';
        isInitializingWhatsApp[schoolHash] = false;
    }
}

async function startWhatsAppForActiveSchools() {
    try {
        const activeSchools = await schoolModel.getAllSchools();
        const schoolsWithSession = [];

        for (const school of activeSchools) {
            const sessionPath = path.join(env.ROOT_DIR, '.baileys_auth', `session_${school.hash}`);
            const oldSessionPath = path.join(env.ROOT_DIR, '.wwebjs_auth', `session-dk_chatbot_session_${school.hash}`);
            if (fs.existsSync(sessionPath) || fs.existsSync(oldSessionPath)) {
                schoolsWithSession.push(school);
            } else {
                whatsappStatuses[school.hash] = 'DISCONNECTED';
            }
        }

        console.log(`[Startup] ${schoolsWithSession.length} escola(s) com sessão ativa de ${activeSchools.length} cadastradas. Iniciando conexões escalonadas...`);

        for (let i = 0; i < schoolsWithSession.length; i++) {
            const school = schoolsWithSession[i];
            console.log(`[Startup] (${i + 1}/${schoolsWithSession.length}) Conectando WhatsApp para [${school.nome_fantasia || school.hash}]...`);
            try {
                await initWhatsApp(school.hash, school);
            } catch (err) {
                console.error(`[Startup] Falha ao iniciar [${school.nome_fantasia || school.hash}]:`, err.message);
            }

            // Intervalo de 1.5s entre cada escola para evitar pico de CPU, I/O e flood no WhatsApp
            if (i < schoolsWithSession.length - 1) {
                await delay(1500);
            }
        }

        console.log(`[Startup] Inicialização escalonada de WhatsApp finalizada.`);
    } catch (err) {
        console.error('Erro ao inicializar WhatsApp no startup:', err);
    }
}

function normalizePairingPhone(rawPhone) {
    let digits = String(rawPhone || '').replace(/\D/g, '');
    if (digits.startsWith('0') && digits.length > 10) {
        digits = digits.replace(/^0+/, '');
    }
    if (digits.length === 10 || digits.length === 11) {
        digits = `55${digits}`;
    }
    if (digits.length < 10 || digits.length > 15) {
        return null;
    }
    return digits;
}

async function requestPairing(hash, rawPhone) {
    const normalizedPhone = normalizePairingPhone(rawPhone);
    if (!normalizedPhone) {
        throw new Error('Informe um número de WhatsApp válido com DDD (ex: (11) 99999-9999).');
    }

    if (whatsappStatuses[hash] === 'CONNECTED' && whatsappClients[hash]) {
        return { status: 'CONNECTED', pairingCode: null };
    }

    const schoolConfig = await schoolModel.getSchoolConfig(hash);
    if (!schoolConfig) {
        throw new Error('Escola não encontrada.');
    }

    await destroyWhatsAppClient(hash);
    await cleanSessionFolder(hash);

    whatsappManualInitRequested[hash] = true;
    whatsappStatuses[hash] = 'INITIALIZING';
    whatsappQrData[hash] = null;
    whatsappPairingCodes[hash] = null;
    whatsappPairingErrors[hash] = null;

    initWhatsApp(hash, schoolConfig, { pairingPhone: normalizedPhone });

    const deadline = Date.now() + 18000;
    while (Date.now() < deadline) {
        if (!whatsappManualInitRequested[hash]) {
            return { status: 'DISCONNECTED', pairingCode: null, cancelled: true };
        }
        if (whatsappPairingCodes[hash]) {
            return {
                status: whatsappStatuses[hash],
                pairingCode: whatsappPairingCodes[hash]
            };
        }
        if (whatsappPairingErrors[hash]) {
            throw new Error(whatsappPairingErrors[hash]);
        }
        if (whatsappStatuses[hash] === 'CONNECTED') {
            return { status: 'CONNECTED', pairingCode: null };
        }
        await delay(250);
    }

    throw new Error('Tempo esgotado ao gerar o código de pareamento. Tente novamente.');
}

async function getStatusInfo(hash, shouldInit = false) {
    let status = whatsappStatuses[hash] || 'DISCONNECTED';
    const qr = whatsappQrData[hash] || null;
    const pairingCode = whatsappPairingCodes[hash] || null;
    const pairingError = whatsappPairingErrors[hash] || null;
    const client = whatsappClients[hash];
    let connectionInfo = null;

    if (status === 'DISCONNECTED' && !isInitializingWhatsApp[hash] && shouldInit) {
        try {
            const schoolConfig = await schoolModel.getSchoolConfig(hash);
            if (schoolConfig) {
                console.log(`[${schoolConfig.nome_fantasia || hash}] Tentando inicializar o WhatsApp via chamada de status...`);
                whatsappManualInitRequested[hash] = true;
                initWhatsApp(hash, schoolConfig);
                status = 'INITIALIZING';
                whatsappStatuses[hash] = 'INITIALIZING';
            }
        } catch (err) {
            console.error('Erro ao reinicializar WhatsApp via rota de status:', err);
        }
    }

    if (status === 'CONNECTED' && client && client.user) {
        connectionInfo = {
            pushname: client.user.name || client.user.notify || 'WhatsApp Bot',
            wid: client.user.id ? client.user.id.split(':')[0] : null
        };
    }

    return { status, qr, pairingCode, pairingError, info: connectionInfo };
}

async function disconnect(hash) {
    const client = whatsappClients[hash];
    const wasConnected = whatsappStatuses[hash] === 'CONNECTED';

    initTokens[hash] = (initTokens[hash] || 0) + 1;
    whatsappStatuses[hash] = 'DISCONNECTING';
    whatsappQrData[hash] = null;
    whatsappPairingCodes[hash] = null;
    whatsappPairingErrors[hash] = null;
    whatsappManualInitRequested[hash] = false;
    isInitializingWhatsApp[hash] = true;

    try {
        if (wasConnected && client && typeof client.logout === 'function') {
            await client.logout().catch(errLogout => {
                console.warn(`[${hash}] Falha ao deslogar soquete Baileys:`, errLogout.message);
            });
        }
    } catch (err) {
        console.error(`Erro ao desconectar WhatsApp da escola ${hash}:`, err);
    }
    await destroyWhatsAppClient(hash);
    await cleanSessionFolder(hash);
    whatsappStatuses[hash] = 'DISCONNECTED';
    isInitializingWhatsApp[hash] = false;
}

function ensureDisconnectedStatus(hash) {
    if (!whatsappClients[hash]) {
        whatsappStatuses[hash] = 'DISCONNECTED';
    }
}

module.exports = {
    initWhatsApp,
    destroyWhatsAppClient,
    cleanSessionFolder,
    startWhatsAppForActiveSchools,
    requestPairing,
    getStatusInfo,
    disconnect,
    ensureDisconnectedStatus
};
