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
    makeCacheableSignalKeyStore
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
const isInitializingWhatsApp = {}; // hash -> boolean
const whatsappManualInitRequested = {}; // hash -> boolean
const sendingAutomatedFor = new Set(); // recipientId
const clientInitTime = {}; // hash -> timestamp
const reconnectTimers = {}; // hash -> timeoutId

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

function scheduleAutoReconnect(schoolHash, delayMs = 5000) {
    if (reconnectTimers[schoolHash]) {
        clearTimeout(reconnectTimers[schoolHash]);
        reconnectTimers[schoolHash] = null;
    }
    console.warn(`[WhatsApp - ${schoolHash}] Agendando reconexão automática em ${delayMs / 1000}s...`);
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
    }, delayMs);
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

async function initWhatsApp(schoolHash, schoolConfig) {
    if (isInitializingWhatsApp[schoolHash]) {
        console.log(`[${schoolConfig.nome_fantasia || schoolHash}] WhatsApp Client (Baileys) já está inicializando, ignorando.`);
        return;
    }
    isInitializingWhatsApp[schoolHash] = true;

    await destroyWhatsAppClient(schoolHash);
    isInitializingWhatsApp[schoolHash] = true;

    console.log(`[${schoolConfig.nome_fantasia || schoolHash}] Inicializando WhatsApp Client (Baileys WebSocket)...`);
    whatsappStatuses[schoolHash] = 'INITIALIZING';
    whatsappQrData[schoolHash] = null;

    try {
        const sessionDir = path.join(env.ROOT_DIR, '.baileys_auth', `session_${schoolHash}`);
        if (!fs.existsSync(sessionDir)) {
            fs.mkdirSync(sessionDir, { recursive: true });
        }

        const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
        const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: [2, 3000, 1017531287] }));

        const sock = makeWASocket({
            version,
            logger,
            printQRInTerminal: false,
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, logger)
            },
            browser: ['DKSOFT Chatbot', 'Chrome', '1.0.0'],
            generateHighQualityLinkPreview: true,
            markOnlineOnConnect: true
        });

        sock.ev.on('creds.update', saveCreds);

        sock.ev.on('connection.update', async (update) => {
            const { connection, lastDisconnect, qr } = update;

            if (qr) {
                console.log(`[${schoolConfig.nome_fantasia || schoolHash}] QR Code recebido para WhatsApp (Baileys).`);

                const isManual = whatsappManualInitRequested[schoolHash] === true;
                if (!isManual) {
                    console.log(`[${schoolConfig.nome_fantasia || schoolHash}] Sessão expirada/inválida detectada no startup. Encerrando soquete para poupar recursos...`);
                    whatsappStatuses[schoolHash] = 'DISCONNECTED';
                    whatsappQrData[schoolHash] = null;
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
                isInitializingWhatsApp[schoolHash] = false;
                whatsappManualInitRequested[schoolHash] = false;
                clientInitTime[schoolHash] = Date.now();
            } else if (connection === 'close') {
                const statusCode = lastDisconnect?.error?.output?.statusCode;
                const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
                console.log(`[${schoolConfig.nome_fantasia || schoolHash}] Conexão WhatsApp encerrada (código ${statusCode || 'desconhecido'}). Reconectar: ${shouldReconnect}`);

                whatsappStatuses[schoolHash] = 'DISCONNECTED';
                whatsappQrData[schoolHash] = null;

                await destroyWhatsAppClient(schoolHash);

                if (shouldReconnect) {
                    scheduleAutoReconnect(schoolHash, 5000);
                } else {
                    console.warn(`[WhatsApp - ${schoolHash}] Sessão encerrada (LOGOUT). Limpando pasta de sessão...`);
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

                try {
                    const school = await schoolModel.getSchoolConfig(schoolHash);
                    const configured = await chatService.isChatbotConfigured(school);
                    if (!configured) {
                        if (!sessionModel.getSession(remoteJid)) {
                            sessionModel.sessions[remoteJid] = { step: 'UNCONFIGURED_BLOCKED', blockedNotified: true };
                            const offlineMsg = chatService.getOfflineMessage((school && school.emoji) || '🤖');
                            sendingAutomatedFor.add(remoteJid);
                            try {
                                await queueSendMessage(schoolHash, async () => {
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
                            for (const textPart of messagesToSend) {
                                if (textPart && textPart.trim()) {
                                    await sock.sendMessage(remoteJid, { text: textPart.trim() });
                                    if (messagesToSend.length > 1) {
                                        await delay(400);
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
        activeSchools.forEach(school => {
            const sessionPath = path.join(env.ROOT_DIR, '.baileys_auth', `session_${school.hash}`);
            const oldSessionPath = path.join(env.ROOT_DIR, '.wwebjs_auth', `session-dk_chatbot_session_${school.hash}`);
            if (fs.existsSync(sessionPath) || fs.existsSync(oldSessionPath)) {
                console.log(`[Startup] Sessão ativa encontrada para a escola [${school.nome_fantasia || school.hash}], iniciando WhatsApp (Baileys)...`);
                initWhatsApp(school.hash, school);
            } else {
                console.log(`[Startup] Nenhuma sessão ativa encontrada para a escola [${school.nome_fantasia || school.hash}], aguardando ativação manual.`);
                whatsappStatuses[school.hash] = 'DISCONNECTED';
            }
        });
    } catch (err) {
        console.error('Erro ao inicializar WhatsApp no startup:', err);
    }
}

async function getStatusInfo(hash, shouldInit = false) {
    let status = whatsappStatuses[hash] || 'DISCONNECTED';
    const qr = whatsappQrData[hash] || null;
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

    return { status, qr, info: connectionInfo };
}

async function disconnect(hash) {
    const client = whatsappClients[hash];

    whatsappStatuses[hash] = 'DISCONNECTING';
    whatsappQrData[hash] = null;
    isInitializingWhatsApp[hash] = true;

    try {
        if (client && typeof client.logout === 'function') {
            await client.logout().catch(errLogout => {
                console.warn(`[${hash}] Falha ao deslogar soquete Baileys:`, errLogout.message);
            });
        }
    } catch (err) {
        console.error(`Erro ao desconectar WhatsApp da escola ${hash}:`, err);
    }
    await destroyWhatsAppClient(hash);

    setTimeout(async () => {
        await cleanSessionFolder(hash);
        whatsappStatuses[hash] = 'DISCONNECTED';
        isInitializingWhatsApp[hash] = false;
    }, 1500);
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
    getStatusInfo,
    disconnect,
    ensureDisconnectedStatus
};
