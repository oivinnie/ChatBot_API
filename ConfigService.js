/**
 * DKSOFT Chatbot - ConfigService
 * Autor: Vinicius P Barbosa
 * Copyright © 2026.
 */

require('dotenv').config();
const mysql = require('mysql2/promise');
const crypto = require('crypto');
const { encrypt, decrypt, encryptId_portal_aluno, decryptId_portal_aluno } = require('./Components/crypto');

const DEFAULT_VALIDADOR_CERTIFICADO_LINK = 'https://suportedksoft.com.br/certificado/';

// Pools de conexão com as bases MySQL
let centralPool = null;
let dksoftPool = null;

// Caches em memória
const configCache = new Map(); // chave (id ou hash) -> { data, timestamp }

// TTLs em milissegundos
const CONFIG_CACHE_TTL = 1000 * 60 * 60; // 1 hora

// Inicializa pools de conexão
function getCentralPool() {
    if (!centralPool) {
        centralPool = mysql.createPool({
            host: process.env.CENTRAL_DB_HOST || 'node270594-chatbot.sp1.br.saveincloud.net.br',
            user: process.env.CENTRAL_DB_USER || 'root',
            password: process.env.CENTRAL_DB_PASSWORD !== undefined ? process.env.CENTRAL_DB_PASSWORD : 'OEBzda28990',
            database: process.env.CENTRAL_DB_NAME || 'central_chatbot',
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
            host: process.env.DKSOFT_DB_HOST || 'mysql30-farm1.kinghost.net',
            user: process.env.DKSOFT_DB_USER || 'dksoft19',
            password: process.env.DKSOFT_DB_PASSWORD || 'escola',
            database: process.env.DKSOFT_DB_NAME || 'dksoft19',
            waitForConnections: true,
            connectionLimit: 10,
            queueLimit: 0,
            connectTimeout: 4000
        });
    }
    return dksoftPool;
}

let schemaReadyPromise = null;
async function ensureSchemaReady() {
    if (schemaReadyPromise) return schemaReadyPromise;

    schemaReadyPromise = (async () => {
        const pool = getCentralPool();
        try {
            await pool.execute(`
                CREATE TABLE IF NOT EXISTS franquias (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    nome VARCHAR(150) DEFAULT NULL,
                    dia_vencimento INT DEFAULT NULL,
                    escola_principal_id INT DEFAULT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
            `);

            try {
                const [fCols] = await pool.execute('SHOW COLUMNS FROM franquias');
                const fColNames = fCols.map(c => c.Field);
                const nomeCol = fCols.find(c => c.Field === 'nome');
                if (nomeCol && nomeCol.Null === 'NO') {
                    await pool.execute('ALTER TABLE franquias MODIFY COLUMN nome VARCHAR(150) DEFAULT NULL');
                }
                if (!fColNames.includes('dia_vencimento')) {
                    await pool.execute('ALTER TABLE franquias ADD COLUMN dia_vencimento INT DEFAULT NULL AFTER nome');
                }
                if (!fColNames.includes('escola_principal_id')) {
                    await pool.execute('ALTER TABLE franquias ADD COLUMN escola_principal_id INT DEFAULT NULL AFTER dia_vencimento');
                    try {
                        await pool.execute('ALTER TABLE franquias ADD CONSTRAINT fk_franquias_escola_principal FOREIGN KEY (escola_principal_id) REFERENCES escola_configs (id_atendimento) ON DELETE CASCADE');
                    } catch (fkErr) {}
                }
                if (!fColNames.includes('created_at')) {
                    await pool.execute('ALTER TABLE franquias ADD COLUMN created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
                }
            } catch (fErr) {
                console.warn('[ConfigService] Aviso ao verificar colunas de franquias:', fErr.message);
            }

            try {
                const [eCols] = await pool.execute('SHOW COLUMNS FROM escola_configs');
                const eColNames = eCols.map(c => c.Field);
                if (!eColNames.includes('show_todas_parcelas')) {
                    await pool.execute('ALTER TABLE escola_configs ADD COLUMN show_todas_parcelas TINYINT(1) DEFAULT 1');
                }
                if (!eColNames.includes('api_token')) {
                    await pool.execute('ALTER TABLE escola_configs ADD COLUMN api_token VARCHAR(255) DEFAULT NULL');
                }
                if (!eColNames.includes('franquia_id')) {
                    await pool.execute('ALTER TABLE escola_configs ADD COLUMN franquia_id INT DEFAULT NULL AFTER status');
                }
            } catch (eErr) {
                console.warn('[ConfigService] Aviso ao verificar colunas de escola_configs:', eErr.message);
            }

            await pool.execute(`
                CREATE TABLE IF NOT EXISTS franquia_escolas (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    franquia_id INT DEFAULT NULL,
                    escola_principal_id INT NOT NULL,
                    id_atendimento_vinculado INT DEFAULT NULL,
                    codigo_empresa INT DEFAULT NULL,
                    cnpj VARCHAR(20) DEFAULT NULL,
                    nome_fantasia VARCHAR(150) NOT NULL,
                    api_token VARCHAR(255) NOT NULL,
                    cadastro_interessados_link VARCHAR(255) DEFAULT NULL,
                    atendimento_numero VARCHAR(50) DEFAULT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    UNIQUE KEY uq_principal_token (escola_principal_id, api_token),
                    CONSTRAINT fk_fe_franquia FOREIGN KEY (franquia_id) REFERENCES franquias (id) ON DELETE SET NULL,
                    CONSTRAINT fk_fe_principal FOREIGN KEY (escola_principal_id) REFERENCES escola_configs (id_atendimento) ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
            `);
        } catch (err) {
            console.error('[ConfigService] Erro ao garantir estrutura do banco central:', err.message);
            schemaReadyPromise = null;
        }
    })();

    return schemaReadyPromise;
}

function buildDefaultCadastroLink(idAtendimento) {
    if (!idAtendimento && idAtendimento !== 0) return '';
    return `https://appdksoft.com.br/leads/?i=${encryptId_portal_aluno(idAtendimento)}`;
}

function suggestFranchiseName(schools = [], fallbackName = '') {
    let baseName = '';
    if (Array.isArray(schools) && schools.length > 0) {
        const firstWithName = schools.find(s => s && s.nome_fantasia && s.nome_fantasia.toString().trim());
        if (firstWithName) {
            baseName = firstWithName.nome_fantasia.toString().trim();
        }
    }
    if (!baseName && fallbackName) {
        baseName = fallbackName.toString().trim();
    }
    if (!baseName) return '';
    return baseName.split(/\s+/).slice(0, 2).join(' ');
}

// Invalida o cache de uma escola
function invalidateCache(idOrHash) {
    if (!idOrHash) return;
    const searchKey = String(idOrHash).trim().toLowerCase();
    
    // Deleta diretamente a chave procurada
    configCache.delete(searchKey);
    
    // Varre todo o cache para encontrar qualquer entrada com id_atendimento ou hash correspondente e limpa
    for (const [key, entry] of configCache.entries()) {
        if (entry && entry.data) {
            const id = String(entry.data.id_atendimento).trim().toLowerCase();
            const hash = String(entry.data.hash).trim().toLowerCase();
            if (id === searchKey || hash === searchKey) {
                configCache.delete(key);
                console.log(`Cache limpo por varredura para chave: ${key}`);
            }
        }
    }
}

async function invalidateFranchiseCaches(franquiaId, extraKeys = []) {
    for (const k of extraKeys) {
        if (k) invalidateCache(k);
    }
    if (!franquiaId) return;
    try {
        const pool = getCentralPool();
        const [rows] = await pool.execute(
            'SELECT id_atendimento, hash FROM escola_configs WHERE franquia_id = ?',
            [franquiaId]
        );
        for (const r of rows) {
            invalidateCache(r.id_atendimento);
            if (r.hash) invalidateCache(r.hash);
        }
    } catch (err) {
        console.warn('[ConfigService] Erro ao invalidar caches da franquia:', err.message);
    }
}

async function getManagedSchools(idAtendimento, fallbackConfig = null, options = {}) {
    await ensureSchemaReady();
    const pool = getCentralPool();
    const principalId = parseInt(idAtendimento);
    if (isNaN(principalId)) return [];

    let cfg = fallbackConfig;
    if (!cfg || cfg.franquia_id === undefined) {
        const [cfgRows] = await pool.execute(
            'SELECT id_atendimento, franquia_id, cnpj, nome_fantasia, api_token, api_keys, cadastro_interessados_link, atendimento_numero FROM escola_configs WHERE id_atendimento = ?',
            [principalId]
        );
        cfg = cfgRows[0] || cfg || null;
    }

    const franqId = cfg && cfg.franquia_id ? parseInt(cfg.franquia_id) : null;
    let rows;
    if (franqId) {
        const [r] = await pool.execute(
            'SELECT * FROM franquia_escolas WHERE (franquia_id IS NOT NULL AND franquia_id = ?) OR escola_principal_id = ? ORDER BY id ASC',
            [franqId, principalId]
        );
        rows = r;
    } else {
        const [r] = await pool.execute(
            'SELECT * FROM franquia_escolas WHERE escola_principal_id = ? ORDER BY id ASC',
            [principalId]
        );
        rows = r;
    }

    // Migração preguiçosa se a escola já tinha token salvo antes da tabela franquia_escolas
    if (rows.length === 0 && !options.skipLegacyMigration) {
        const legacyToken = cfg ? (cfg.api_token || cfg.api_keys || '').toString().trim() : '';
        if (legacyToken) {
            const defaultLink = buildDefaultCadastroLink(principalId);
            const cadastroLink = (cfg.cadastro_interessados_link || '').toString().trim() || defaultLink;
            const atendNum = (cfg.atendimento_numero || '').toString().trim() || null;
            try {
                await pool.execute(`
                    INSERT IGNORE INTO franquia_escolas (
                        franquia_id, escola_principal_id, id_atendimento_vinculado,
                        codigo_empresa, cnpj, nome_fantasia, api_token, cadastro_interessados_link, atendimento_numero
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                `, [
                    franqId,
                    principalId,
                    principalId,
                    principalId,
                    cfg.cnpj || null,
                    cfg.nome_fantasia || `Escola ${principalId}`,
                    legacyToken,
                    cadastroLink,
                    atendNum
                ]);
                if (franqId) {
                    const [seeded] = await pool.execute(
                        'SELECT * FROM franquia_escolas WHERE (franquia_id IS NOT NULL AND franquia_id = ?) OR escola_principal_id = ? ORDER BY id ASC',
                        [franqId, principalId]
                    );
                    rows = seeded;
                } else {
                    const [seeded] = await pool.execute(
                        'SELECT * FROM franquia_escolas WHERE escola_principal_id = ? ORDER BY id ASC',
                        [principalId]
                    );
                    rows = seeded;
                }
            } catch (seedErr) {
                console.warn('[ConfigService] Erro ao migrar escola legada para franquia_escolas:', seedErr.message);
            }
        }
    }

    return rows.map(row => {
        const linkedId = row.id_atendimento_vinculado || row.codigo_empresa || principalId;
        const defaultLink = buildDefaultCadastroLink(linkedId);
        return {
            id: row.id,
            franquia_id: row.franquia_id || null,
            escola_principal_id: row.escola_principal_id,
            id_atendimento_vinculado: row.id_atendimento_vinculado || null,
            codigo_empresa: row.codigo_empresa || null,
            cnpj: row.cnpj || '',
            nome_fantasia: (row.nome_fantasia || '').toString().trim(),
            api_token: (row.api_token || '').toString().trim(),
            cadastro_interessados_link: (row.cadastro_interessados_link || '').toString().trim() || defaultLink,
            atendimento_numero: (row.atendimento_numero || '').toString().trim()
        };
    });
}

// Busca a configuração da escola no banco central do chatbot (escola_configs)
async function getSchoolConfig(idOrHash) {
    if (!idOrHash) return null;
    let strKey = String(idOrHash).trim();
    
    const decryptedId = decryptId_portal_aluno(strKey);
    if (decryptedId) {
        strKey = decryptedId;
    }

    if (strKey === 'teste0' || strKey === '0') {
        return {
            id_atendimento: 0,
            hash: 'teste0',
            cnpj: '00000000000000',
            nome_fantasia: 'DKSOFT TESTE',
            nome_exibicao: 'DKSOFT TESTE',
            is_franchise: false,
            schools: [],
            portal_aluno_link: 'https://suportedksoft.com.br/portal_aluno/index?i=' + encryptId_portal_aluno(0),
            cadastro_interessados_link: 'https://appdksoft.com.br/leads/?i=' + encryptId_portal_aluno(0),
            validador_certificado_link: 'https://suportedksoft.com.br/certificado/',
            theme: 'indigo',
            emoji: '🤖',
            show_financeiro: true,
            show_horarios: true,
            show_boletim: true,
            show_plataforma: true,
            show_conteudo: true,
            show_validador: true,
            show_interessados: true,
            atendimento_numero: '',
            widget_position: 'right',
            widget_text: 'Testar Chatbot',
            vencimento: '2099-12-31',
            overdue: false,
            blocked: false
        };
    }

    await ensureSchemaReady();
    const now = Date.now();

    // Verifica cache de configuração
    const cached = configCache.get(strKey);
    if (cached && (now - cached.timestamp < CONFIG_CACHE_TTL)) {
        return cached.data;
    }

    const pool = getCentralPool();
    let rows;
    
    // Busca por id_atendimento ou por hash com LEFT JOIN em franquias (incluindo dia_vencimento)
    try {
        if (/^\d+$/.test(strKey)) {
            const [r] = await pool.execute(`
                SELECT ec.*, f.nome AS nome_franquia, f.dia_vencimento AS dia_vencimento_franquia
                FROM escola_configs ec
                LEFT JOIN franquias f ON ec.franquia_id = f.id
                WHERE ec.id_atendimento = ?
            `, [parseInt(strKey)]);
            rows = r;
        } else {
            const [r] = await pool.execute(`
                SELECT ec.*, f.nome AS nome_franquia, f.dia_vencimento AS dia_vencimento_franquia
                FROM escola_configs ec
                LEFT JOIN franquias f ON ec.franquia_id = f.id
                WHERE ec.hash = ?
            `, [strKey]);
            rows = r;
        }
    } catch (joinErr) {
        console.warn('[ConfigService] Tabela franquias não cadastrada ou indisponível, usando fallback de busca simples:', joinErr.message);
        if (/^\d+$/.test(strKey)) {
            const [r] = await pool.execute('SELECT * FROM escola_configs WHERE id_atendimento = ?', [parseInt(strKey)]);
            rows = r;
        } else {
            const [r] = await pool.execute('SELECT * FROM escola_configs WHERE hash = ?', [strKey]);
            rows = r;
        }
    }

    if (!rows || rows.length === 0) {
        return null;
    }

    const config = rows[0];

    // Se pertence a uma franquia, verifica se alguma escola da franquia está atrasada
    if (config.franquia_id) {
        let franchiseBlocked = false;
        try {
            const [siblings] = await pool.execute(
                'SELECT vencimento FROM escola_configs WHERE franquia_id = ? AND status = "ativo"',
                [config.franquia_id]
            );

            const today = new Date();
            today.setHours(0, 0, 0, 0);

            for (const sibling of siblings) {
                if (sibling.vencimento) {
                    const venc = new Date(sibling.vencimento);
                    if (config.dia_vencimento_franquia) {
                        venc.setDate(config.dia_vencimento_franquia);
                    }
                    venc.setHours(0, 0, 0, 0);

                    const blockLimit = new Date(venc);
                    blockLimit.setDate(blockLimit.getDate() + 2);

                    if (today.getTime() > blockLimit.getTime()) {
                        franchiseBlocked = true;
                        break;
                    }
                }
            }
        } catch (errDb) {
            console.error('Erro ao verificar bloqueio da franquia:', errDb.message);
        }
        config.franchise_blocked = franchiseBlocked;
    }

    // Converte show_... fields para booleanos se necessário
    const booleanFields = [
        'show_financeiro', 'show_horarios', 'show_boletim', 
        'show_plataforma', 'show_conteudo', 'show_validador', 'show_interessados', 'show_todas_parcelas'
    ];
    booleanFields.forEach(field => {
        if (config[field] !== undefined) {
            config[field] = !!config[field];
        }
    });
    if (config.show_todas_parcelas === undefined) {
        config.show_todas_parcelas = true;
    }

    config.api_token = (config.api_token || config.api_keys || process.env.DKSOFT_API_TOKEN || '').toString().trim();

    if (config && config.id_atendimento) {
        const encId = encryptId_portal_aluno(config.id_atendimento);
        const defaultPortal = `https://suportedksoft.com.br/portal_aluno/index?i=${encId}`;
        const defaultCrm = `https://appdksoft.com.br/leads/?i=${encId}`;
        const defaultValidador = `https://suportedksoft.com.br/certificado/`;

        config.portal_aluno_link = defaultPortal;

        if (!config.cadastro_interessados_link || !config.cadastro_interessados_link.trim()) {
            config.cadastro_interessados_link = defaultCrm;
        }
        if (!config.validador_certificado_link || !config.validador_certificado_link.trim()) {
            config.validador_certificado_link = defaultValidador;
        }
    }

    // Carrega escolas gerenciadas pelo painel (franquia_escolas) e eventuais irmãos legados (franquia_id)
    const managedSchools = await getManagedSchools(config.id_atendimento, config);
    let legacySiblingsCount = 0;
    if (config.franquia_id) {
        try {
            const [legacyRows] = await pool.execute(
                'SELECT id_atendimento, nome_fantasia, api_token, api_keys FROM escola_configs WHERE franquia_id = ? AND status = "ativo" AND id_atendimento != ?',
                [config.franquia_id, config.id_atendimento]
            );
            const knownTokens = new Set(managedSchools.map(s => s.api_token).filter(Boolean));
            const knownLinkedIds = new Set(managedSchools.map(s => s.id_atendimento_vinculado).filter(Boolean));
            for (const sib of legacyRows) {
                const sibToken = (sib.api_token || sib.api_keys || '').toString().trim();
                if (!knownLinkedIds.has(sib.id_atendimento) && (!sibToken || !knownTokens.has(sibToken))) {
                    legacySiblingsCount++;
                }
            }
        } catch (sibErr) {}
    }

    const totalEffectiveSchools = managedSchools.length + legacySiblingsCount;
    config.schools = managedSchools;
    config.suggested_nome_franquia = suggestFranchiseName(managedSchools, config.nome_fantasia);

    if (totalEffectiveSchools >= 2) {
        config.is_franchise = true;
        config.nome_franquia = (config.nome_franquia && config.nome_franquia.trim())
            ? config.nome_franquia.trim()
            : config.suggested_nome_franquia;
        config.nome_exibicao = config.nome_franquia || config.nome_fantasia;
    } else {
        // Com 0 ou 1 escola, nunca usa nome de franquia
        config.is_franchise = false;
        config.nome_franquia = null;
        if (managedSchools.length === 1) {
            config.nome_exibicao = managedSchools[0].nome_fantasia || config.nome_fantasia;
            config.api_token = managedSchools[0].api_token;
            config.cadastro_interessados_link = managedSchools[0].cadastro_interessados_link || config.cadastro_interessados_link;
            config.atendimento_numero = managedSchools[0].atendimento_numero || '';
        } else {
            config.nome_exibicao = config.nome_fantasia;
        }
    }

    // Salva no cache sob ambas as chaves (ID e Hash)
    const cacheEntry = { data: config, timestamp: now };
    configCache.set(String(config.id_atendimento), cacheEntry);
    configCache.set(String(config.hash), cacheEntry);

    return config;
}

// Salva ou atualiza as configurações da escola no banco central
async function saveSchoolConfig(configData) {
    await ensureSchemaReady();
    const pool = getCentralPool();
    const {
        id_atendimento, hash, cnpj, nome_fantasia,
        portal_aluno_link, cadastro_interessados_link, validador_certificado_link,
        theme, emoji, show_financeiro, show_horarios, show_boletim,
        show_plataforma, show_conteudo, show_validador, show_interessados, show_todas_parcelas,
        atendimento_numero, widget_position, widget_text
    } = configData;

    if (!id_atendimento) {
        throw new Error('id_atendimento é obrigatório.');
    }

    const insertQuery = `
        INSERT INTO escola_configs (
            id_atendimento, hash, cnpj, nome_fantasia,
            portal_aluno_link, cadastro_interessados_link, validador_certificado_link,
            theme, emoji, show_financeiro, show_horarios, show_boletim,
            show_plataforma, show_conteudo, show_validador, show_interessados, show_todas_parcelas,
            atendimento_numero, widget_position, widget_text, database_path, db_password, host, port, db_user
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
            portal_aluno_link = VALUES(portal_aluno_link),
            cadastro_interessados_link = VALUES(cadastro_interessados_link),
            validador_certificado_link = VALUES(validador_certificado_link),
            theme = VALUES(theme),
            emoji = VALUES(emoji),
            show_financeiro = VALUES(show_financeiro),
            show_horarios = VALUES(show_horarios),
            show_boletim = VALUES(show_boletim),
            show_plataforma = VALUES(show_plataforma),
            show_conteudo = VALUES(show_conteudo),
            show_validador = VALUES(show_validador),
            show_interessados = VALUES(show_interessados),
            show_todas_parcelas = VALUES(show_todas_parcelas),
            atendimento_numero = VALUES(atendimento_numero),
            widget_position = VALUES(widget_position),
            widget_text = VALUES(widget_text)
    `;

    await pool.execute(insertQuery, [
        id_atendimento, hash, cnpj, nome_fantasia,
        portal_aluno_link ? portal_aluno_link.trim() : '',
        cadastro_interessados_link ? cadastro_interessados_link.trim() : '',
        (validador_certificado_link && validador_certificado_link.trim()) ? validador_certificado_link.trim() : DEFAULT_VALIDADOR_CERTIFICADO_LINK,
        theme || 'indigo',
        emoji || '🤖',
        show_financeiro !== false,
        show_horarios !== false,
        show_boletim !== false,
        show_plataforma !== false,
        show_conteudo !== false,
        show_validador !== false,
        show_interessados !== false,
        show_todas_parcelas !== false,
        atendimento_numero || '',
        widget_position || 'right',
        widget_text || 'Posso ajudar?',
        '',
        '',
        '',
        0,
        ''
    ]);

    // Persiste o api_token da API DKSOFT com segurança quando enviado explicitamente
    const rawApiToken = (configData.api_token !== undefined ? configData.api_token : configData.api_keys);
    if (rawApiToken !== undefined) {
        const cleanToken = (rawApiToken || '').toString().trim() || null;
        try {
            await pool.execute('UPDATE escola_configs SET api_token = ?, api_keys = ? WHERE id_atendimento = ?', [cleanToken, cleanToken, id_atendimento]);
        } catch (tokenUpdateErr) {
            try {
                await pool.execute('UPDATE escola_configs SET api_keys = ? WHERE id_atendimento = ?', [cleanToken, id_atendimento]);
            } catch (kErr) {}
        }
    }

    // Limpa o cache
    invalidateCache(id_atendimento);
}

// Sincroniza registro de franquia na tabela franquias conforme quantidade de escolas configuradas
async function syncFranchiseRecord(mainConfig, managedSchools, explicitFranchiseName = undefined) {
    const pool = getCentralPool();
    const principalId = mainConfig.id_atendimento;
    let franchiseId = mainConfig.franquia_id || null;

    if (managedSchools.length >= 2) {
        const suggested = suggestFranchiseName(managedSchools, mainConfig.nome_fantasia);
        let desiredName = explicitFranchiseName !== undefined
            ? (explicitFranchiseName || '').toString().trim()
            : '';

        if (franchiseId) {
            if (!desiredName) {
                const [fRows] = await pool.execute('SELECT nome FROM franquias WHERE id = ?', [franchiseId]);
                desiredName = (fRows[0] && fRows[0].nome && fRows[0].nome.trim()) ? fRows[0].nome.trim() : suggested;
            }
            await pool.execute('UPDATE franquias SET nome = ? WHERE id = ?', [desiredName || suggested, franchiseId]);
            await pool.execute(
                'UPDATE franquia_escolas SET franquia_id = ? WHERE escola_principal_id = ? OR franquia_id = ?',
                [franchiseId, principalId, franchiseId]
            );
        } else {
            const finalName = desiredName || suggested;
            const [res] = await pool.execute(
                'INSERT INTO franquias (nome, escola_principal_id) VALUES (?, ?)',
                [finalName, principalId]
            );
            franchiseId = res.insertId;
            await pool.execute('UPDATE escola_configs SET franquia_id = ? WHERE id_atendimento = ?', [franchiseId, principalId]);
            await pool.execute('UPDATE franquia_escolas SET franquia_id = ? WHERE escola_principal_id = ?', [franchiseId, principalId]);
        }

        // Vincula também quaisquer outras escolas já cadastradas em escola_configs que pertençam à lista desta franquia
        for (const unit of managedSchools) {
            const unitId = unit.id_atendimento_vinculado || unit.codigo_empresa;
            if (!unitId || unitId === principalId) continue;
            try {
                const [existingUnitRows] = await pool.execute(
                    'SELECT id_atendimento, franquia_id FROM escola_configs WHERE id_atendimento = ?',
                    [unitId]
                );
                if (existingUnitRows.length > 0 && !existingUnitRows[0].franquia_id) {
                    await pool.execute(`
                        UPDATE escola_configs SET
                            franquia_id = ?,
                            validador_certificado_link = ?,
                            theme = ?,
                            emoji = ?,
                            show_financeiro = ?,
                            show_horarios = ?,
                            show_boletim = ?,
                            show_plataforma = ?,
                            show_conteudo = ?,
                            show_validador = ?,
                            show_interessados = ?,
                            show_todas_parcelas = ?,
                            widget_position = ?,
                            widget_text = ?,
                            api_token = COALESCE(NULLIF(api_token, ''), ?),
                            api_keys = COALESCE(NULLIF(api_keys, ''), ?),
                            cadastro_interessados_link = COALESCE(NULLIF(cadastro_interessados_link, ''), ?),
                            atendimento_numero = COALESCE(NULLIF(atendimento_numero, ''), ?)
                        WHERE id_atendimento = ? AND franquia_id IS NULL
                    `, [
                        franchiseId,
                        mainConfig.validador_certificado_link || DEFAULT_VALIDADOR_CERTIFICADO_LINK,
                        mainConfig.theme || 'indigo',
                        mainConfig.emoji || '🤖',
                        mainConfig.show_financeiro !== false,
                        mainConfig.show_horarios !== false,
                        mainConfig.show_boletim !== false,
                        mainConfig.show_plataforma !== false,
                        mainConfig.show_conteudo !== false,
                        mainConfig.show_validador !== false,
                        mainConfig.show_interessados !== false,
                        mainConfig.show_todas_parcelas !== false,
                        mainConfig.widget_position || 'right',
                        mainConfig.widget_text || 'Posso ajudar?',
                        unit.api_token || null,
                        unit.api_token || null,
                        unit.cadastro_interessados_link || '',
                        unit.atendimento_numero || '',
                        unitId
                    ]);
                }
            } catch (linkErr) {
                console.warn('[ConfigService] Aviso ao vincular escola_configs à franquia:', linkErr.message);
            }
        }
    } else {
        // <= 1 escola: limpa franquia criada automaticamente pelo cliente (mantém se criada pelo suporte com vencimento ou outras escolas não representadas)
        if (franchiseId) {
            const [fRows] = await pool.execute(
                'SELECT id, dia_vencimento, escola_principal_id FROM franquias WHERE id = ?',
                [franchiseId]
            );
            const knownUnitIds = new Set(
                managedSchools.map(m => m.id_atendimento_vinculado || m.codigo_empresa).filter(Boolean)
            );
            knownUnitIds.add(principalId);

            const [allFranchiseEscolas] = await pool.execute(
                'SELECT id_atendimento FROM escola_configs WHERE franquia_id = ?',
                [franchiseId]
            );
            const unrepresentedOthers = allFranchiseEscolas.filter(e => !knownUnitIds.has(e.id_atendimento)).length;
            const franq = fRows[0];

            if (franq && franq.escola_principal_id !== null && franq.dia_vencimento === null && unrepresentedOthers === 0) {
                await pool.execute('UPDATE escola_configs SET franquia_id = NULL WHERE franquia_id = ?', [franq.id]);
                await pool.execute('UPDATE franquia_escolas SET franquia_id = NULL WHERE franquia_id = ? OR escola_principal_id = ?', [franq.id, principalId]);
                await pool.execute('DELETE FROM franquias WHERE id = ?', [franq.id]);
                franchiseId = null;
            }
        }
    }

    return franchiseId;
}

async function addManagedSchool(idOrHash, schoolData) {
    await ensureSchemaReady();
    const mainConfig = await getSchoolConfig(idOrHash);
    if (!mainConfig) {
        throw new Error('Escola principal não encontrada.');
    }

    const pool = getCentralPool();
    const principalId = mainConfig.id_atendimento;
    const franqId = mainConfig.franquia_id || null;
    const cleanToken = (schoolData.api_token || '').toString().trim();
    if (!cleanToken) {
        throw new Error('Token da API DKSOFT é obrigatório.');
    }

    const [dupRows] = franqId
        ? await pool.execute(
            'SELECT id FROM franquia_escolas WHERE ((franquia_id IS NOT NULL AND franquia_id = ?) OR escola_principal_id = ?) AND api_token = ?',
            [franqId, principalId, cleanToken]
        )
        : await pool.execute(
            'SELECT id FROM franquia_escolas WHERE escola_principal_id = ? AND api_token = ?',
            [principalId, cleanToken]
        );
    if (dupRows.length > 0) {
        throw new Error('Esta escola/token já foi adicionada à lista.');
    }

    const linkedId = schoolData.id_atendimento_vinculado ? parseInt(schoolData.id_atendimento_vinculado) : null;
    const defaultLink = buildDefaultCadastroLink(linkedId || schoolData.codigo_empresa || principalId);
    const cadastroLink = (schoolData.cadastro_interessados_link || '').toString().trim() || defaultLink;
    const atendNum = (schoolData.atendimento_numero || '').toString().replace(/\D/g, '') || null;
    const nomeFantasia = (schoolData.nome_fantasia || '').toString().trim() || `Escola ${schoolData.codigo_empresa || ''}`.trim();
    const codigoEmpresa = schoolData.codigo_empresa ? parseInt(schoolData.codigo_empresa) : null;
    const cnpj = (schoolData.cnpj || '').toString().trim() || null;

    await pool.execute(`
        INSERT INTO franquia_escolas (
            franquia_id, escola_principal_id, id_atendimento_vinculado,
            codigo_empresa, cnpj, nome_fantasia, api_token,
            cadastro_interessados_link, atendimento_numero
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
        franqId,
        principalId,
        linkedId,
        codigoEmpresa,
        cnpj,
        nomeFantasia,
        cleanToken,
        cadastroLink,
        atendNum
    ]);

    const updatedSchools = await getManagedSchools(principalId, mainConfig);

    // Sincroniza escola_configs para manter compatibilidade quando houver apenas 1 escola
    if (updatedSchools.length === 1) {
        await pool.execute(
            'UPDATE escola_configs SET api_token = ?, api_keys = ?, cadastro_interessados_link = ?, atendimento_numero = ? WHERE id_atendimento = ?',
            [cleanToken, cleanToken, cadastroLink, atendNum || '', principalId]
        );
    }

    const activeFranchiseId = await syncFranchiseRecord(mainConfig, updatedSchools);
    await invalidateFranchiseCaches(activeFranchiseId || franqId, [principalId, mainConfig.hash, linkedId]);

    return await getSchoolConfig(principalId);
}

async function removeManagedSchool(idOrHash, schoolRowId) {
    await ensureSchemaReady();
    const mainConfig = await getSchoolConfig(idOrHash);
    if (!mainConfig) {
        throw new Error('Escola principal não encontrada.');
    }

    const pool = getCentralPool();
    const principalId = mainConfig.id_atendimento;
    const franqId = mainConfig.franquia_id || null;
    const rowId = parseInt(schoolRowId);
    if (isNaN(rowId)) {
        throw new Error('Identificador de escola inválido.');
    }

    const [targetRows] = franqId
        ? await pool.execute(
            'SELECT * FROM franquia_escolas WHERE id = ? AND ((franquia_id IS NOT NULL AND franquia_id = ?) OR escola_principal_id = ?)',
            [rowId, franqId, principalId]
        )
        : await pool.execute(
            'SELECT * FROM franquia_escolas WHERE id = ? AND escola_principal_id = ?',
            [rowId, principalId]
        );

    if (targetRows.length === 0) {
        throw new Error('Escola não encontrada na lista.');
    }

    const deletedRow = targetRows[0];
    const deletedLinkedId = deletedRow.id_atendimento_vinculado || deletedRow.codigo_empresa || null;

    await pool.execute('DELETE FROM franquia_escolas WHERE id = ?', [rowId]);

    // Se o usuário logado em outra unidade removeu a unidade que era escola_principal_id, transfere a propriedade das linhas restantes
    if (franqId && deletedRow.escola_principal_id !== principalId && deletedLinkedId === deletedRow.escola_principal_id) {
        await pool.execute(
            'UPDATE franquia_escolas SET escola_principal_id = ? WHERE franquia_id = ? AND escola_principal_id = ?',
            [principalId, franqId, deletedRow.escola_principal_id]
        );
        await pool.execute(
            'UPDATE franquias SET escola_principal_id = ? WHERE id = ? AND escola_principal_id = ?',
            [principalId, franqId, deletedRow.escola_principal_id]
        );
    }

    // Desvincula da franquia a escola removida se ela possuir login próprio diferente do usuário atual
    if (deletedLinkedId && deletedLinkedId !== principalId && franqId) {
        await pool.execute(
            'UPDATE escola_configs SET franquia_id = NULL, api_token = NULL, api_keys = NULL WHERE id_atendimento = ? AND franquia_id = ?',
            [deletedLinkedId, franqId]
        );
    }

    const remaining = await getManagedSchools(principalId, mainConfig, { skipLegacyMigration: true });

    if (remaining.length === 1) {
        const only = remaining[0];
        if (only.escola_principal_id !== principalId) {
            await pool.execute('UPDATE franquia_escolas SET escola_principal_id = ? WHERE id = ?', [principalId, only.id]);
        }
        await pool.execute(
            'UPDATE escola_configs SET api_token = ?, api_keys = ?, cadastro_interessados_link = ?, atendimento_numero = ? WHERE id_atendimento = ?',
            [only.api_token, only.api_token, only.cadastro_interessados_link || '', only.atendimento_numero || '', principalId]
        );
    } else if (remaining.length === 0) {
        mainConfig.api_token = '';
        mainConfig.api_keys = '';
        await pool.execute(
            'UPDATE escola_configs SET api_token = NULL, api_keys = NULL, atendimento_numero = "", cadastro_interessados_link = "" WHERE id_atendimento = ?',
            [principalId]
        );
    }

    await syncFranchiseRecord(mainConfig, remaining);
    await invalidateFranchiseCaches(franqId, [principalId, mainConfig.hash, deletedLinkedId]);

    return await getSchoolConfig(principalId);
}

async function updateManagedSchoolsAndFranchise(idOrHash, { nome_franquia, schools, sharedConfig = null }) {
    await ensureSchemaReady();
    const mainConfig = await getSchoolConfig(idOrHash);
    if (!mainConfig) {
        throw new Error('Escola principal não encontrada.');
    }

    const pool = getCentralPool();
    const principalId = mainConfig.id_atendimento;
    const franqId = mainConfig.franquia_id || null;

    if (Array.isArray(schools)) {
        for (const item of schools) {
            if (!item || !item.id) continue;
            const [existingRows] = franqId
                ? await pool.execute(
                    'SELECT id, id_atendimento_vinculado, codigo_empresa FROM franquia_escolas WHERE id = ? AND ((franquia_id IS NOT NULL AND franquia_id = ?) OR escola_principal_id = ?)',
                    [parseInt(item.id), franqId, principalId]
                )
                : await pool.execute(
                    'SELECT id, id_atendimento_vinculado, codigo_empresa FROM franquia_escolas WHERE id = ? AND escola_principal_id = ?',
                    [parseInt(item.id), principalId]
                );
            if (existingRows.length === 0) continue;
            const existing = existingRows[0];
            const defaultLink = buildDefaultCadastroLink(existing.id_atendimento_vinculado || existing.codigo_empresa || principalId);
            const cleanLink = (item.cadastro_interessados_link || '').toString().trim() || defaultLink;
            const cleanPhone = (item.atendimento_numero || '').toString().replace(/\D/g, '') || null;

            await pool.execute(
                'UPDATE franquia_escolas SET cadastro_interessados_link = ?, atendimento_numero = ? WHERE id = ?',
                [cleanLink, cleanPhone, existing.id]
            );
        }
    }

    const managedSchools = await getManagedSchools(principalId, mainConfig);

    if (managedSchools.length === 1) {
        const only = managedSchools[0];
        await pool.execute(
            'UPDATE escola_configs SET api_token = ?, api_keys = ?, cadastro_interessados_link = ?, atendimento_numero = ? WHERE id_atendimento = ?',
            [only.api_token, only.api_token, only.cadastro_interessados_link || '', only.atendimento_numero || '', principalId]
        );
    }

    const activeFranchiseId = await syncFranchiseRecord(mainConfig, managedSchools, nome_franquia);

    // Propaga opções compartilhadas do chatbot para todas as escolas pertencentes à mesma franquia
    if (activeFranchiseId && managedSchools.length >= 2 && sharedConfig) {
        await pool.execute(`
            UPDATE escola_configs SET
                validador_certificado_link = ?,
                theme = ?,
                emoji = ?,
                show_financeiro = ?,
                show_boletim = ?,
                show_validador = ?,
                show_interessados = ?,
                show_todas_parcelas = ?,
                widget_position = ?,
                widget_text = ?
            WHERE franquia_id = ?
        `, [
            (sharedConfig.validador_certificado_link && sharedConfig.validador_certificado_link.trim()) ? sharedConfig.validador_certificado_link.trim() : DEFAULT_VALIDADOR_CERTIFICADO_LINK,
            sharedConfig.theme || 'indigo',
            sharedConfig.emoji || '🤖',
            sharedConfig.show_financeiro !== false,
            sharedConfig.show_boletim !== false,
            sharedConfig.show_validador !== false,
            sharedConfig.show_interessados !== false,
            sharedConfig.show_todas_parcelas !== false,
            sharedConfig.widget_position || 'right',
            sharedConfig.widget_text || 'Posso ajudar?',
            activeFranchiseId
        ]);
    }

    await invalidateFranchiseCaches(activeFranchiseId || franqId, [principalId, mainConfig.hash]);
}

// Localiza se uma escola pertence a alguma franquia configurada em outra conta (para herdar configs no login)
async function findFranchiseContextForSchool(idAtendimento) {
    await ensureSchemaReady();
    const pool = getCentralPool();
    const schoolId = parseInt(idAtendimento);
    if (isNaN(schoolId)) return null;

    const [feRows] = await pool.execute(`
        SELECT fe.*, f.escola_principal_id AS franq_principal_id
        FROM franquia_escolas fe
        INNER JOIN franquias f ON fe.franquia_id = f.id
        WHERE (fe.id_atendimento_vinculado = ? OR fe.codigo_empresa = ?)
          AND fe.franquia_id IS NOT NULL
        ORDER BY fe.id ASC
        LIMIT 1
    `, [schoolId, schoolId]);

    if (feRows.length === 0) {
        return null;
    }

    const matchedUnit = feRows[0];
    const franqId = matchedUnit.franquia_id;
    const preferredPrincipal = matchedUnit.franq_principal_id || matchedUnit.escola_principal_id;

    const [tplRows] = await pool.execute(
        'SELECT * FROM escola_configs WHERE franquia_id = ? ORDER BY (id_atendimento = ?) DESC, id_atendimento ASC LIMIT 1',
        [franqId, preferredPrincipal]
    );

    return {
        franquia_id: franqId,
        matchedUnit: {
            ...matchedUnit,
            cadastro_interessados_link: (matchedUnit.cadastro_interessados_link || '').toString().trim() || buildDefaultCadastroLink(schoolId),
            atendimento_numero: (matchedUnit.atendimento_numero || '').toString().trim()
        },
        templateConfig: tplRows[0] || null
    };
}

// Busca todas as escolas configuradas para inicialização do WhatsApp
async function getAllSchools() {
    const pool = getCentralPool();
    const [rows] = await pool.execute("SELECT * FROM escola_configs");
    return rows;
}

// Map to throttle real-time queries to dksoft19 database (cooldown of 5 minutes)
const lastRealTimeCheckMap = new Map();
const REALTIME_CHECK_COOLDOWN = 1000 * 60 * 5; // 5 minutos

// Atualiza as colunas de controle de pagamento no banco central
async function updateSchoolPaymentInfo(idAtendimento, numeroLancamento, vencimento) {
    const pool = getCentralPool();
    let formattedVenc = null;
    if (vencimento) {
        const d = new Date(vencimento);
        if (!isNaN(d.getTime())) {
            formattedVenc = d.toISOString().split('T')[0];
        }
    }
    await pool.execute(
        'UPDATE escola_configs SET numero_lancamento = ?, vencimento = ? WHERE id_atendimento = ?',
        [numeroLancamento, formattedVenc, idAtendimento]
    );
    invalidateCache(idAtendimento);
}

// Remove as configurações da escola do banco central e limpa caches
async function deleteSchoolConfig(idAtendimento) {
    const pool = getCentralPool();
    await pool.execute('DELETE FROM escola_configs WHERE id_atendimento = ?', [idAtendimento]);
    invalidateCache(idAtendimento);
}

// Verifica se o DKAPP está ativo e a situação é ativa (A) para o cliente no dksoft19
async function verifySchoolDkappStatus(idAtendimento) {
    const dkPool = getDksoftPool();
    const [rows] = await dkPool.execute(
        'SELECT dkapp, situacao FROM TCLIENTES WHERE id_cliente = ?',
        [idAtendimento]
    );
    if (rows.length === 0) {
        return false; // Não localizado -> Inativo
    }
    const client = rows[0];
    const isDkappActive = client.dkapp && client.dkapp.trim().toUpperCase() === 'S';
    const isSituacaoActive = client.situacao && client.situacao.trim().toUpperCase() === 'A';
    return isDkappActive && isSituacaoActive;
}

// Sincroniza a mensalidade de uma escola com o dksoft19
async function syncSchoolPayment(school) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const idAtendimento = school.id_atendimento;
    
    // Primeiro verifica se o DKAPP continua ativo e a situação ativa no dksoft19
    try {
        const isDkappActive = await verifySchoolDkappStatus(idAtendimento);
        if (!isDkappActive) {
            console.log(`[ConfigService - Sinc] Escola ${idAtendimento} inativou o DKAPP no dksoft19. Removendo do banco do chatbot.`);
            await deleteSchoolConfig(idAtendimento);
            return null;
        }
    } catch (dkappErr) {
        console.error(`[ConfigService - Sinc] Erro ao verificar status do DKAPP para escola ${idAtendimento}:`, dkappErr.message);
        // Em caso de erro de conexão com o dksoft19, continuamos para não apagar a escola por falha temporária
    }

    const localVenc = school.vencimento ? new Date(school.vencimento) : null;
    if (localVenc) {
        localVenc.setHours(0, 0, 0, 0);
    }

    const dkPool = getDksoftPool();

    // Caso 1: Vencimento local no passado (atrasado)
    if (localVenc && today.getTime() > localVenc.getTime()) {
        if (!school.numero_lancamento) {
            return school;
        }
        console.log(`[ConfigService - Sinc] Verificando lançamento ${school.numero_lancamento} da escola ${idAtendimento}...`);
        const [rows] = await dkPool.execute(
            "SELECT quitado, vencimento FROM TCAIXA WHERE numero_lancamento = ? AND id_cliente = ?",
            [school.numero_lancamento, idAtendimento]
        );

        if (rows.length > 0) {
            const dkInvoice = rows[0];
            if (dkInvoice.quitado === 'S') {
                console.log(`[ConfigService - Sinc] Lançamento ${school.numero_lancamento} quitado! Buscando próximo vencimento...`);
                // Busca o próximo vencimento mais recente em aberto
                const [nextRows] = await dkPool.execute(
                    "SELECT numero_lancamento, vencimento FROM TCAIXA WHERE id_cliente = ? AND quitado = 'N' ORDER BY vencimento DESC LIMIT 1",
                    [idAtendimento]
                );
                if (nextRows.length > 0) {
                    const nextVenc = nextRows[0].vencimento;
                    const nextNum = nextRows[0].numero_lancamento;
                    await updateSchoolPaymentInfo(idAtendimento, nextNum, nextVenc);
                } else {
                    await updateSchoolPaymentInfo(idAtendimento, null, null);
                }
                return await getSchoolConfig(idAtendimento);
            } else {
                // Se ainda está aberto ('N'), mas a data de vencimento foi alterada/prorrogada no dksoft19
                const dkVencDate = dkInvoice.vencimento ? new Date(dkInvoice.vencimento) : null;
                if (dkVencDate) {
                    dkVencDate.setHours(0, 0, 0, 0);
                    const localVencTime = localVenc.getTime();
                    const dkVencTime = dkVencDate.getTime();
                    if (localVencTime !== dkVencTime) {
                        console.log(`[ConfigService - Sinc] Vencimento do lançamento ${school.numero_lancamento} prorrogado no dksoft19 de ${school.vencimento} para ${dkInvoice.vencimento}. Atualizando...`);
                        await updateSchoolPaymentInfo(idAtendimento, school.numero_lancamento, dkInvoice.vencimento);
                        return await getSchoolConfig(idAtendimento);
                    }
                }
            }
        } else {
            // Lançamento local não localizado no dksoft19 (foi excluído/renumerado)
            console.log(`[ConfigService - Sinc] Lançamento local ${school.numero_lancamento} não localizado no dksoft19. Buscando lançamento aberto mais recente...`);
            const [nextRows] = await dkPool.execute(
                "SELECT numero_lancamento, vencimento FROM TCAIXA WHERE id_cliente = ? AND quitado = 'N' ORDER BY vencimento DESC LIMIT 1",
                [idAtendimento]
            );
            if (nextRows.length > 0) {
                const nextVenc = nextRows[0].vencimento;
                const nextNum = nextRows[0].numero_lancamento;
                await updateSchoolPaymentInfo(idAtendimento, nextNum, nextVenc);
            } else {
                await updateSchoolPaymentInfo(idAtendimento, null, null);
            }
            return await getSchoolConfig(idAtendimento);
        }
    } 
    // Caso 2: Vencimento local é NULL (não possui parcelas vencendo registradas)
    else if (!localVenc) {
        console.log(`[ConfigService - Sinc] Escola ${idAtendimento} sem vencimento local. Buscando se há lançamento em aberto no dksoft19...`);
        const [rows] = await dkPool.execute(
            "SELECT numero_lancamento, vencimento FROM TCAIXA WHERE id_cliente = ? AND quitado = 'N' ORDER BY vencimento DESC LIMIT 1",
            [idAtendimento]
        );
        if (rows.length > 0) {
            const newVenc = rows[0].vencimento;
            const newNum = rows[0].numero_lancamento;
            console.log(`[ConfigService - Sinc] Registrando vencimento ${newVenc} e lançamento ${newNum} para escola ${idAtendimento}...`);
            await updateSchoolPaymentInfo(idAtendimento, newNum, newVenc);
            return await getSchoolConfig(idAtendimento);
        }
    }

    return school;
}

// Checagem em tempo real sob demanda na abertura do widget
async function checkAndSyncSchoolPaymentOnDemand(school, forceSync = false) {
    if (!school) return null;

    const idAtendimento = school.id_atendimento;
    const localVenc = school.vencimento ? new Date(school.vencimento) : null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (localVenc) {
        localVenc.setHours(0, 0, 0, 0);
    }

    // Só sincroniza se estiver com vencimento local no passado
    if (localVenc && today.getTime() > localVenc.getTime()) {
        const lastCheck = lastRealTimeCheckMap.get(idAtendimento);
        const now = Date.now();

        // Respeita o cooldown se forceSync for false
        if (!forceSync && lastCheck && (now - lastCheck < REALTIME_CHECK_COOLDOWN)) {
            console.log(`[ConfigService - OnDemand] Pulando consulta ao dksoft19 para escola ${idAtendimento} (cooldown ativo).`);
            return school;
        }

        lastRealTimeCheckMap.set(idAtendimento, now);

        try {
            console.log(`[ConfigService - OnDemand] Iniciando checagem em tempo real para escola ${idAtendimento} (forceSync: ${forceSync})...`);
            return await syncSchoolPayment(school);
        } catch (err) {
            console.error(`[ConfigService - OnDemand] Erro ao sincronizar pagamento sob demanda da escola ${idAtendimento}:`, err.message);
            return school;
        }
    }

    return school;
}

/**
 * Obtém a lista de escolas ativas pertencentes ao chatbot/franquia
 * @param {string} currentHash Hash da escola que iniciou o atendimento
 * @returns {Promise<Array<{schoolKey: string, hash: string, nome_fantasia: string, api_token: string, cadastro_interessados_link: string, atendimento_numero: string}>>}
 */
async function getFranchiseSchools(currentHash) {
    const mainConfig = await getSchoolConfig(currentHash);
    if (!mainConfig) return [];

    const managed = await getManagedSchools(mainConfig.id_atendimento, mainConfig);
    const result = managed.map(m => ({
        id: m.id,
        schoolKey: `fe_${m.id}`,
        hash: mainConfig.hash,
        id_atendimento_vinculado: m.id_atendimento_vinculado || mainConfig.id_atendimento,
        nome_fantasia: m.nome_fantasia,
        api_token: m.api_token,
        cadastro_interessados_link: m.cadastro_interessados_link || mainConfig.cadastro_interessados_link,
        atendimento_numero: m.atendimento_numero || ''
    }));

    // Compatibilidade com escolas vinculadas diretamente em franquias pelo painel de suporte (/admin/franquias)
    if (mainConfig.franquia_id) {
        const pool = getCentralPool();
        let rows = [];
        try {
            const [r] = await pool.execute(
                `SELECT ec.id_atendimento, ec.hash, ec.nome_fantasia, ec.vencimento, ec.cadastro_interessados_link, ec.atendimento_numero, ec.api_token, ec.api_keys 
                 FROM escola_configs ec
                 WHERE ec.franquia_id = ? AND ec.status = 'ativo'`,
                [mainConfig.franquia_id]
            );
            rows = r;
        } catch (errCol) {
            const [r] = await pool.execute(
                `SELECT ec.id_atendimento, ec.hash, ec.nome_fantasia, ec.vencimento, ec.cadastro_interessados_link, ec.atendimento_numero, ec.api_keys 
                 FROM escola_configs ec
                 WHERE ec.franquia_id = ? AND ec.status = 'ativo'`,
                [mainConfig.franquia_id]
            );
            rows = r;
        }

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const knownTokens = new Set(result.map(r => r.api_token).filter(Boolean));
        const knownLinkedIds = new Set(result.map(r => r.id_atendimento_vinculado).filter(Boolean));
        // Evita re-incluir a própria escola principal se o usuário removeu todas as escolas da lista
        knownLinkedIds.add(mainConfig.id_atendimento);

        for (const school of rows) {
            if (school.vencimento) {
                const venc = new Date(school.vencimento);
                venc.setHours(0, 0, 0, 0);
                const blockLimit = new Date(venc);
                blockLimit.setDate(blockLimit.getDate() + 2);
                if (today.getTime() > blockLimit.getTime()) {
                    continue; // Ignora escola bloqueada por pagamento
                }
            }

            const sibToken = (school.api_token || school.api_keys || '').toString().trim();
            if (knownLinkedIds.has(school.id_atendimento) || (sibToken && knownTokens.has(sibToken))) {
                continue;
            }

            const sibDefaultCrm = buildDefaultCadastroLink(school.id_atendimento);
            result.push({
                id: null,
                schoolKey: `ec_${school.hash}`,
                hash: school.hash,
                id_atendimento_vinculado: school.id_atendimento,
                nome_fantasia: school.nome_fantasia,
                api_token: sibToken,
                cadastro_interessados_link: (school.cadastro_interessados_link || '').toString().trim() || sibDefaultCrm,
                atendimento_numero: (school.atendimento_numero || '').toString().trim()
            });
        }
    }

    return result;
}

module.exports = {
    encrypt,
    decrypt,
    encryptId_portal_aluno,
    decryptId_portal_aluno,
    ensureSchemaReady,
    buildDefaultCadastroLink,
    suggestFranchiseName,
    getManagedSchools,
    addManagedSchool,
    removeManagedSchool,
    updateManagedSchoolsAndFranchise,
    findFranchiseContextForSchool,
    invalidateFranchiseCaches,
    getSchoolConfig,
    saveSchoolConfig,
    invalidateCache,
    getAllSchools,
    getDksoftPool,
    getCentralPool,
    updateSchoolPaymentInfo,
    syncSchoolPayment,
    checkAndSyncSchoolPaymentOnDemand,
    deleteSchoolConfig,
    verifySchoolDkappStatus,
    getFranchiseSchools
};
