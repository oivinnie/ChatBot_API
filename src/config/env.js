/**
 * Carregamento centralizado de variáveis de ambiente a partir de config/.env
 */

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const ROOT_DIR = path.resolve(__dirname, '../..');
const SUB_ENV_PATH = path.join(ROOT_DIR, 'config', '.env');
const ROOT_ENV_PATH = path.join(ROOT_DIR, '.env');

if (fs.existsSync(SUB_ENV_PATH)) {
    dotenv.config({ path: SUB_ENV_PATH });
} else if (fs.existsSync(ROOT_ENV_PATH)) {
    dotenv.config({ path: ROOT_ENV_PATH });
} else {
    dotenv.config();
}

function getRequiredEnv(name, { allowEmpty = false } = {}) {
    const value = process.env[name];
    if (value === undefined || (!allowEmpty && String(value).trim() === '')) {
        throw new Error(`FATAL: A variável de ambiente ${name} não está definida em config/.env`);
    }
    return value;
}

module.exports = {
    ROOT_DIR,
    SUB_ENV_PATH,
    getRequiredEnv,
    get port() {
        return process.env.PORT || 3000;
    },
    get dksoftApiUrl() {
        return (process.env.DKSOFT_API_URL || 'https://dkapi.dksoft.com.br').replace(/\/+$/, '');
    },
    get dksoftApiToken() {
        return (process.env.DKSOFT_API_TOKEN || '').toString().trim();
    },
    get demoApiToken() {
        return (process.env.DEMO_API_TOKEN || '').toString().trim();
    },
    get demoStudentId() {
        return (process.env.DEMO_STUDENT_ID || '').toString().trim();
    }
};
