/**
 * DKSOFT Chatbot - Serviço de Criptografia de Links
 */

const crypto = require('crypto');
const { getRequiredEnv } = require('../config/env');

function getPortalAlunoKey() {
    return getRequiredEnv('PORTAL_ALUNO_KEY');
}

/**
 * Criptografa o ID de atendimento para uso nos links do Portal do Aluno / CRM
 * @param {string|number} id
 * @param {string} key
 * @returns {string} base64url
 */
function encryptId_portal_aluno(id, key = getPortalAlunoKey()) {
    if (!id && id !== 0) return '';
    const iv = crypto.randomBytes(16);
    const keyBuf = Buffer.alloc(32, 0);
    keyBuf.write(key, 'utf8');

    const cipher = crypto.createCipheriv('aes-256-cbc', keyBuf, iv);
    const ciphertextBase64 = Buffer.concat([cipher.update(String(id), 'utf8'), cipher.final()]).toString('base64');

    const combined = Buffer.concat([iv, Buffer.from(ciphertextBase64, 'ascii')]);
    const base64url = combined.toString('base64');
    return base64url.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Descriptografa o parâmetro ?i= para obter o ID de atendimento original
 * @param {string} encryptedId
 * @param {string} key
 * @returns {string|null} id_atendimento ou null
 */
function decryptId_portal_aluno(encryptedId, key = getPortalAlunoKey()) {
    if (!encryptedId || typeof encryptedId !== 'string') return null;
    try {
        let base64 = encryptedId.replace(/-/g, '+').replace(/_/g, '/');
        while (base64.length % 4 !== 0) {
            base64 += '=';
        }
        const buf = Buffer.from(base64, 'base64');
        if (buf.length <= 16) return null;

        const iv = buf.subarray(0, 16);
        const ciphertextBase64 = buf.subarray(16).toString('ascii');

        const keyBuf = Buffer.alloc(32, 0);
        keyBuf.write(key, 'utf8');

        const decipher = crypto.createDecipheriv('aes-256-cbc', keyBuf, iv);
        const decrypted = Buffer.concat([decipher.update(Buffer.from(ciphertextBase64, 'base64')), decipher.final()]).toString('utf8');
        return decrypted && /^\d+$/.test(decrypted) ? decrypted : null;
    } catch (err) {
        return null;
    }
}

module.exports = {
    encryptId_portal_aluno,
    decryptId_portal_aluno
};
