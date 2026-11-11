/**
 * Configuração dos pools de conexão MySQL (sem credenciais hardcoded no código)
 */

const mysql = require('mysql2/promise');
const { getRequiredEnv } = require('./env');

let centralPool = null;
let dksoftPool = null;

function getCentralPool() {
    if (!centralPool) {
        centralPool = mysql.createPool({
            host: getRequiredEnv('CENTRAL_DB_HOST'),
            port: parseInt(process.env.CENTRAL_DB_PORT || '3306', 10),
            user: getRequiredEnv('CENTRAL_DB_USER'),
            password: getRequiredEnv('CENTRAL_DB_PASSWORD', { allowEmpty: true }),
            database: getRequiredEnv('CENTRAL_DB_NAME'),
            waitForConnections: true,
            connectionLimit: 10,
            queueLimit: 0,
            connectTimeout: 4000
        });
    }
    return centralPool;
}

function getDksoftPool() {
    if (!dksoftPool) {
        dksoftPool = mysql.createPool({
            host: getRequiredEnv('DKSOFT_DB_HOST'),
            port: parseInt(process.env.DKSOFT_DB_PORT || '3306', 10),
            user: getRequiredEnv('DKSOFT_DB_USER'),
            password: getRequiredEnv('DKSOFT_DB_PASSWORD'),
            database: getRequiredEnv('DKSOFT_DB_NAME'),
            waitForConnections: true,
            connectionLimit: 10,
            queueLimit: 0,
            connectTimeout: 4000
        });
    }
    return dksoftPool;
}

module.exports = {
    getCentralPool,
    getDksoftPool
};
