/**
 * DKSOFT Chatbot - SchoolModel
 * Acesso a dados, cache e regras de persistência de escolas e unidades no banco central
 */

const crypto = require('crypto');
const { getCentralPool, getDksoftPool } = require('../config/database');
const env = require('../config/env');
const {
    encryptId_portal_aluno,
    decryptId_portal_aluno
} = require('../services/cryptoService');

const DEFAULT_VALIDADOR_CERTIFICADO_LINK = 'https://suportedksoft.com.br/certificado/';
const DEMO_SCHOOL_HASH = 'demo';

// Caches em memória
const configCache = new Map(); // chave (id ou hash) -> { data, timestamp }
const CONFIG_CACHE_TTL = 1000 * 60 * 60; // 1 hora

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
                console.warn('[SchoolModel] Aviso ao verificar colunas de franquias:', fErr.message);
            }

            try {
                const [eCols] = await pool.execute('SHOW COLUMNS FROM escola_configs');
                const eColNames = eCols.map(c => c.Field);
                if (!eColNames.includes('show_todas_parcelas')) {
                    await pool.execute('ALTER TABLE escola_configs ADD COLUMN show_todas_parcelas TINYINT(1) DEFAULT 1');
                }
                if (!eColNames.includes('show_plataforma')) {
                    await pool.execute('ALTER TABLE escola_configs ADD COLUMN show_plataforma TINYINT(1) DEFAULT 1');
                }
                if (!eColNames.includes('api_token')) {
                    await pool.execute('ALTER TABLE escola_configs ADD COLUMN api_token VARCHAR(255) DEFAULT NULL');
                }
                if (!eColNames.includes('franquia_id')) {
                    await pool.execute('ALTER TABLE escola_configs ADD COLUMN franquia_id INT DEFAULT NULL AFTER status');
                }
            } catch (eErr) {
                console.warn('[SchoolModel] Aviso ao verificar colunas de escola_configs:', eErr.message);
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
            console.error('[SchoolModel] Erro ao garantir estrutura do banco central:', err.message);
            schemaReadyPromise = null;
        }
    })();

    return schemaReadyPromise;
}

function buildDefaultCadastroLink(idAtendimento) {
    if (!idAtendimento && idAtendimento !== 0) return '';
    return `https://appdksoft.com.br/leads/?i=${encryptId_portal_aluno(idAtendimento)}`;
}

function buildDefaultPortalAlunoLink(idAtendimento) {
    if (!idAtendimento && idAtendimento !== 0) return '';
    return `https://dkportal.com.br/portal_aluno?i=${encryptId_portal_aluno(idAtendimento)}`;
}

function maskToken(token) {
    const clean = (token || '').toString().trim();
    if (!clean) return 'Não informado';
    if (clean.length <= 8) return '••••' + clean.slice(-4);
    return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

function isUnitForPrincipal(unit, mainConfig) {
    if (!unit || !mainConfig) return false;
    const principalId = parseInt(mainConfig.id_atendimento, 10);
    if (!isNaN(principalId)) {
        const linkedId = unit.id_atendimento_vinculado ? parseInt(unit.id_atendimento_vinculado, 10) : null;
        const codeId = unit.codigo_empresa ? parseInt(unit.codigo_empresa, 10) : null;
        if (linkedId === principalId || codeId === principalId) {
            return true;
        }
    }
    const mainCnpj = (mainConfig.cnpj || '').toString().replace(/\D/g, '');
    const unitCnpj = (unit.cnpj || '').toString().replace(/\D/g, '');
    return Boolean(mainCnpj && unitCnpj && mainCnpj === unitCnpj);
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
    return baseName.split(/\s+/).slice(0, 2).join(' ').slice(0, 20);
}

function invalidateCache(idOrHash) {
    if (!idOrHash) return;
    const searchKey = String(idOrHash).trim().toLowerCase();

    configCache.delete(searchKey);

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
        console.warn('[SchoolModel] Erro ao invalidar caches da franquia:', err.message);
    }
}

async function getFranchisePeerIds(franquiaId) {
    if (!franquiaId) return [];
    try {
        const pool = getCentralPool();
        const [rows] = await pool.execute(
            'SELECT id_atendimento, hash FROM escola_configs WHERE franquia_id = ?',
            [franquiaId]
        );
        return rows;
    } catch (err) {
        return [];
    }
}

async function getManagedSchools(idAtendimento, fallbackConfig = null, options = {}) {
    await ensureSchemaReady();
    const pool = getCentralPool();
    const principalId = parseInt(idAtendimento, 10);
    if (isNaN(principalId)) return [];

    let cfg = fallbackConfig;
    if (!cfg || cfg.franquia_id === undefined) {
        const [cfgRows] = await pool.execute(
            'SELECT id_atendimento, franquia_id, cnpj, nome_fantasia, api_token, cadastro_interessados_link, atendimento_numero FROM escola_configs WHERE id_atendimento = ?',
            [principalId]
        );
        cfg = cfgRows[0] || cfg || null;
    }

    const franqId = cfg && cfg.franquia_id ? parseInt(cfg.franquia_id, 10) : null;
    const query = franqId
        ? 'SELECT * FROM franquia_escolas WHERE (franquia_id IS NOT NULL AND franquia_id = ?) OR escola_principal_id = ? ORDER BY id ASC'
        : 'SELECT * FROM franquia_escolas WHERE escola_principal_id = ? ORDER BY id ASC';
    const params = franqId ? [franqId, principalId] : [principalId];

    let [rows] = await pool.execute(query, params);

    if (rows.length === 0 && !options.skipLegacyMigration) {
        const legacyToken = cfg ? (cfg.api_token || '').toString().trim() : '';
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
                [rows] = await pool.execute(query, params);
            } catch (seedErr) {
                console.warn('[SchoolModel] Erro ao migrar escola legada para franquia_escolas:', seedErr.message);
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
            portal_aluno_link: buildDefaultPortalAlunoLink(linkedId),
            cadastro_interessados_link: (row.cadastro_interessados_link || '').toString().trim() || defaultLink,
            atendimento_numero: (row.atendimento_numero || '').toString().trim()
        };
    });
}

function getDemoSchoolConfig() {
    if (!env.demoApiToken) return null;
    return {
        id_atendimento: 0,
        hash: DEMO_SCHOOL_HASH,
        cnpj: '',
        nome_fantasia: 'DKSoft',
        nome_exibicao: 'DKSoft',
        is_demo: true,
        is_franchise: false,
        schools: [],
        api_token: env.demoApiToken,
        allowed_student_id: env.demoStudentId,
        portal_aluno_link: buildDefaultPortalAlunoLink(0),
        cadastro_interessados_link: '',
        validador_certificado_link: DEFAULT_VALIDADOR_CERTIFICADO_LINK,
        theme: 'indigo',
        emoji: '🤖',
        show_financeiro: true,
        show_horarios: true,
        show_boletim: true,
        show_plataforma: true,
        show_conteudo: true,
        show_validador: true,
        show_interessados: false,
        show_todas_parcelas: true,
        atendimento_numero: '',
        widget_position: 'right',
        widget_text: 'Posso ajudar?',
        blocked: false
    };
}

async function getSchoolConfig(idOrHash, { allowNumericId = true } = {}) {
    if (!idOrHash) return null;
    let strKey = String(idOrHash).trim();

    if (strKey === DEMO_SCHOOL_HASH) {
        return getDemoSchoolConfig();
    }

    if (!allowNumericId && /^\d+$/.test(strKey)) {
        return null;
    }

    const decryptedId = decryptId_portal_aluno(strKey);
    if (decryptedId) {
        strKey = decryptedId;
    }

    if (strKey === 'teste0' || (allowNumericId && strKey === '0')) {
        return {
            id_atendimento: 0,
            hash: 'teste0',
            cnpj: '00000000000000',
            nome_fantasia: 'DKSOFT TESTE',
            nome_exibicao: 'DKSOFT TESTE',
            is_franchise: false,
            schools: [],
            portal_aluno_link: buildDefaultPortalAlunoLink(0),
            cadastro_interessados_link: 'https://appdksoft.com.br/leads/?i=' + encryptId_portal_aluno(0),
            validador_certificado_link: DEFAULT_VALIDADOR_CERTIFICADO_LINK,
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
            blocked: false
        };
    }

    await ensureSchemaReady();
    const now = Date.now();

    const cached = configCache.get(strKey);
    if (cached && (now - cached.timestamp < CONFIG_CACHE_TTL)) {
        return cached.data;
    }

    const pool = getCentralPool();
    const isNumericKey = /^\d+$/.test(strKey);
    const param = isNumericKey ? parseInt(strKey, 10) : strKey;
    let rows;

    try {
        const joinQuery = isNumericKey
            ? `SELECT ec.*, f.nome AS nome_franquia FROM escola_configs ec LEFT JOIN franquias f ON ec.franquia_id = f.id WHERE ec.id_atendimento = ?`
            : `SELECT ec.*, f.nome AS nome_franquia FROM escola_configs ec LEFT JOIN franquias f ON ec.franquia_id = f.id WHERE ec.hash = ?`;
        const [r] = await pool.execute(joinQuery, [param]);
        rows = r;
    } catch (joinErr) {
        console.warn('[SchoolModel] Tabela franquias não cadastrada ou indisponível, usando fallback de busca simples:', joinErr.message);
        const simpleQuery = isNumericKey
            ? 'SELECT * FROM escola_configs WHERE id_atendimento = ?'
            : 'SELECT * FROM escola_configs WHERE hash = ?';
        const [r] = await pool.execute(simpleQuery, [param]);
        rows = r;
    }

    if (!rows || rows.length === 0) {
        return null;
    }

    const config = rows[0];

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

    config.api_token = (config.api_token || env.dksoftApiToken || '').toString().trim();

    if (config && config.id_atendimento) {
        const encId = encryptId_portal_aluno(config.id_atendimento);
        config.portal_aluno_link = buildDefaultPortalAlunoLink(config.id_atendimento);

        if (!config.cadastro_interessados_link || !config.cadastro_interessados_link.trim()) {
            config.cadastro_interessados_link = `https://appdksoft.com.br/leads/?i=${encId}`;
        }
        if (!config.validador_certificado_link || !config.validador_certificado_link.trim()) {
            config.validador_certificado_link = DEFAULT_VALIDADOR_CERTIFICADO_LINK;
        }
    }

    const managedSchools = await getManagedSchools(config.id_atendimento, config);
    let legacySiblingsCount = 0;
    if (config.franquia_id) {
        try {
            const [legacyRows] = await pool.execute(
                'SELECT id_atendimento, nome_fantasia, api_token FROM escola_configs WHERE franquia_id = ? AND status = "ativo" AND id_atendimento != ?',
                [config.franquia_id, config.id_atendimento]
            );
            const knownTokens = new Set(managedSchools.map(s => s.api_token).filter(Boolean));
            const knownLinkedIds = new Set(managedSchools.map(s => s.id_atendimento_vinculado).filter(Boolean));
            for (const sib of legacyRows) {
                const sibToken = (sib.api_token || '').toString().trim();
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
            ? config.nome_franquia.trim().slice(0, 20)
            : config.suggested_nome_franquia;
        config.nome_exibicao = config.nome_franquia || config.nome_fantasia;
    } else {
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

    const cacheEntry = { data: config, timestamp: now };
    configCache.set(String(config.id_atendimento), cacheEntry);
    configCache.set(String(config.hash), cacheEntry);

    return config;
}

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
            atendimento_numero, widget_position, widget_text
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
        widget_text || 'Posso ajudar?'
    ]);

    if (configData.api_token !== undefined) {
        const cleanToken = (configData.api_token || '').toString().trim() || null;
        await pool.execute('UPDATE escola_configs SET api_token = ? WHERE id_atendimento = ?', [cleanToken, id_atendimento]);
    }

    invalidateCache(id_atendimento);
}

async function syncFranchiseRecord(mainConfig, managedSchools, explicitFranchiseName = undefined) {
    const pool = getCentralPool();
    const principalId = mainConfig.id_atendimento;
    let franchiseId = mainConfig.franquia_id || null;

    if (managedSchools.length >= 2) {
        const suggested = suggestFranchiseName(managedSchools, mainConfig.nome_fantasia);
        let desiredName = explicitFranchiseName !== undefined
            ? (explicitFranchiseName || '').toString().trim().slice(0, 20)
            : '';

        if (franchiseId) {
            if (!desiredName) {
                const [fRows] = await pool.execute('SELECT nome FROM franquias WHERE id = ?', [franchiseId]);
                desiredName = (fRows[0] && fRows[0].nome && fRows[0].nome.trim()) ? fRows[0].nome.trim().slice(0, 20) : suggested;
            }
            const finalName = (desiredName || suggested).slice(0, 20);
            await pool.execute('UPDATE franquias SET nome = ? WHERE id = ?', [finalName, franchiseId]);
            await pool.execute(
                'UPDATE franquia_escolas SET franquia_id = ? WHERE escola_principal_id = ? OR franquia_id = ?',
                [franchiseId, principalId, franchiseId]
            );
        } else {
            const finalName = (desiredName || suggested).slice(0, 20);
            const [res] = await pool.execute(
                'INSERT INTO franquias (nome, escola_principal_id) VALUES (?, ?)',
                [finalName, principalId]
            );
            franchiseId = res.insertId;
            await pool.execute('UPDATE escola_configs SET franquia_id = ? WHERE id_atendimento = ?', [franchiseId, principalId]);
            await pool.execute('UPDATE franquia_escolas SET franquia_id = ? WHERE escola_principal_id = ?', [franchiseId, principalId]);
        }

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
                        unit.cadastro_interessados_link || '',
                        unit.atendimento_numero || '',
                        unitId
                    ]);
                }
            } catch (linkErr) {
                console.warn('[SchoolModel] Aviso ao vincular escola_configs à franquia:', linkErr.message);
            }
        }
    } else if (franchiseId) {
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

    const incomingCode = schoolData.codigo_empresa ? parseInt(schoolData.codigo_empresa, 10) : (schoolData.id_atendimento_vinculado ? parseInt(schoolData.id_atendimento_vinculado, 10) : null);
    const incomingCnpj = (schoolData.cnpj || '').toString().replace(/\D/g, '');

    // Verifica se a escola ou o token já constam na lista de escolas gerenciadas
    const existingSchools = await getManagedSchools(principalId, mainConfig);
    if (existingSchools.length === 0 && !isUnitForPrincipal(schoolData, mainConfig)) {
        const principalLabel = [mainConfig.id_atendimento, mainConfig.nome_fantasia].filter(Boolean).join(' - ');
        throw new Error(`O primeiro token adicionado deve ser o da escola logada no painel (${principalLabel}).`);
    }
    let duplicateUnit = null;

    for (const existing of existingSchools) {
        const existingCode = existing.codigo_empresa ? parseInt(existing.codigo_empresa, 10) : (existing.id_atendimento_vinculado ? parseInt(existing.id_atendimento_vinculado, 10) : null);
        const existingCnpj = (existing.cnpj || '').toString().replace(/\D/g, '');

        const tokenMatch = existing.api_token && existing.api_token === cleanToken;
        const codeMatch = Boolean(incomingCode && existingCode && incomingCode === existingCode);
        const cnpjMatch = Boolean(incomingCnpj && existingCnpj && incomingCnpj === existingCnpj);

        if (tokenMatch || codeMatch || cnpjMatch) {
            duplicateUnit = existing;
            break;
        }
    }

    if (duplicateUnit) {
        const schoolIdentifier = duplicateUnit.codigo_empresa || duplicateUnit.id_atendimento_vinculado || duplicateUnit.id_atendimento || incomingCode || duplicateUnit.nome_fantasia || '';
        const maskedToken = maskToken(duplicateUnit.api_token || cleanToken);
        throw new Error(`A escola ${schoolIdentifier} já foi adicionada com o token ${maskedToken}`);
    }

    // Checagem direta de segurança no banco franquia_escolas
    const [dupSqlRows] = franqId
        ? await pool.execute(
            `SELECT id, codigo_empresa, id_atendimento_vinculado, cnpj, nome_fantasia, api_token
             FROM franquia_escolas
             WHERE ((franquia_id IS NOT NULL AND franquia_id = ?) OR escola_principal_id = ?)
               AND (
                   api_token = ?
                   ${incomingCode ? 'OR codigo_empresa = ? OR id_atendimento_vinculado = ?' : ''}
                   ${incomingCnpj ? 'OR REPLACE(REPLACE(REPLACE(REPLACE(cnpj, ".", ""), "/", ""), "-", ""), " ", "") = ?' : ''}
               )
             LIMIT 1`,
            [
                franqId, principalId, cleanToken,
                ...(incomingCode ? [incomingCode, incomingCode] : []),
                ...(incomingCnpj ? [incomingCnpj] : [])
            ]
        )
        : await pool.execute(
            `SELECT id, codigo_empresa, id_atendimento_vinculado, cnpj, nome_fantasia, api_token
             FROM franquia_escolas
             WHERE escola_principal_id = ?
               AND (
                   api_token = ?
                   ${incomingCode ? 'OR codigo_empresa = ? OR id_atendimento_vinculado = ?' : ''}
                   ${incomingCnpj ? 'OR REPLACE(REPLACE(REPLACE(REPLACE(cnpj, ".", ""), "/", ""), "-", ""), " ", "") = ?' : ''}
               )
             LIMIT 1`,
            [
                principalId, cleanToken,
                ...(incomingCode ? [incomingCode, incomingCode] : []),
                ...(incomingCnpj ? [incomingCnpj] : [])
            ]
        );

    if (dupSqlRows.length > 0) {
        const dup = dupSqlRows[0];
        const schoolIdentifier = dup.codigo_empresa || dup.id_atendimento_vinculado || incomingCode || dup.nome_fantasia || '';
        const maskedToken = maskToken(dup.api_token || cleanToken);
        throw new Error(`A escola ${schoolIdentifier} já foi adicionada com o token ${maskedToken}`);
    }

    if (await isTokenUsedElsewhere(cleanToken, principalId, franqId)) {
        throw new Error('Token já utilizado, solicite outro ao suporte');
    }

    const linkedId = schoolData.id_atendimento_vinculado ? parseInt(schoolData.id_atendimento_vinculado, 10) : null;
    const defaultLink = buildDefaultCadastroLink(linkedId || schoolData.codigo_empresa || principalId);
    const cadastroLink = (schoolData.cadastro_interessados_link || '').toString().trim() || defaultLink;
    const atendNum = (schoolData.atendimento_numero || '').toString().replace(/\D/g, '') || null;
    const nomeFantasia = (schoolData.nome_fantasia || '').toString().trim() || `Escola ${schoolData.codigo_empresa || ''}`.trim();
    const codigoEmpresa = schoolData.codigo_empresa ? parseInt(schoolData.codigo_empresa, 10) : null;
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

    if (isUnitForPrincipal({ id_atendimento_vinculado: linkedId, codigo_empresa: codigoEmpresa, cnpj }, mainConfig)) {
        await pool.execute(
            'UPDATE escola_configs SET api_token = ?, cadastro_interessados_link = ?, atendimento_numero = ? WHERE id_atendimento = ?',
            [cleanToken, cadastroLink, atendNum || '', principalId]
        );
    }

    const activeFranchiseId = await syncFranchiseRecord(mainConfig, updatedSchools);
    await invalidateFranchiseCaches(activeFranchiseId || franqId, [principalId, mainConfig.hash, linkedId]);

    return await getSchoolConfig(principalId);
}

async function ensurePrincipalConfigRow(unitRow, newPrincipalId, templateConfig) {
    const pool = getCentralPool();
    const [existingRows] = await pool.execute(
        'SELECT * FROM escola_configs WHERE id_atendimento = ? LIMIT 1',
        [newPrincipalId]
    );

    const nomeFantasia = (unitRow.nome_fantasia || (existingRows[0] && existingRows[0].nome_fantasia) || `Escola ${newPrincipalId}`).toString().trim();
    const cadastroLink = (unitRow.cadastro_interessados_link || '').toString().trim() || buildDefaultCadastroLink(newPrincipalId);
    const atendNum = (unitRow.atendimento_numero || '').toString().trim();
    const unitToken = (unitRow.api_token || '').toString().trim();

    if (existingRows.length > 0) {
        const existing = existingRows[0];
        await pool.execute(
            `UPDATE escola_configs SET
                api_token = ?,
                cadastro_interessados_link = ?,
                atendimento_numero = ?
             WHERE id_atendimento = ?`,
            [
                unitToken || existing.api_token || null,
                cadastroLink || existing.cadastro_interessados_link || '',
                atendNum || existing.atendimento_numero || '',
                newPrincipalId
            ]
        );
        return existing.hash;
    }

    let cnpjValue = (unitRow.cnpj || '').toString().trim();
    if (!cnpjValue) {
        try {
            const centralRows = await findCentralClientsById(newPrincipalId);
            if (centralRows && centralRows[0] && centralRows[0].cnpj) {
                cnpjValue = centralRows[0].cnpj.toString().trim();
            }
        } catch (err) {}
    }

    const cleanDoc = cnpjValue.replace(/\D/g, '');
    const newHash = crypto
        .createHash('sha256')
        .update(`${newPrincipalId}_${nomeFantasia}_${cleanDoc}`)
        .digest('hex');

    await saveSchoolConfig({
        id_atendimento: newPrincipalId,
        hash: newHash,
        cnpj: cnpjValue || cleanDoc || '',
        nome_fantasia: nomeFantasia,
        api_token: unitToken,
        portal_aluno_link: buildDefaultPortalAlunoLink(newPrincipalId),
        cadastro_interessados_link: cadastroLink,
        validador_certificado_link: (templateConfig && templateConfig.validador_certificado_link) || DEFAULT_VALIDADOR_CERTIFICADO_LINK,
        theme: (templateConfig && templateConfig.theme) || 'indigo',
        emoji: (templateConfig && templateConfig.emoji) || '🤖',
        show_financeiro: templateConfig ? templateConfig.show_financeiro !== false : true,
        show_horarios: templateConfig ? templateConfig.show_horarios !== false : true,
        show_boletim: templateConfig ? templateConfig.show_boletim !== false : true,
        show_plataforma: templateConfig ? templateConfig.show_plataforma !== false : true,
        show_conteudo: templateConfig ? templateConfig.show_conteudo !== false : true,
        show_validador: templateConfig ? templateConfig.show_validador !== false : true,
        show_interessados: templateConfig ? templateConfig.show_interessados !== false : true,
        show_todas_parcelas: templateConfig ? templateConfig.show_todas_parcelas !== false : true,
        atendimento_numero: atendNum,
        widget_position: (templateConfig && templateConfig.widget_position) || 'right',
        widget_text: (templateConfig && templateConfig.widget_text) || 'Posso ajudar?'
    });

    return newHash;
}

async function removeManagedSchool(idOrHash, schoolRowId, options = {}) {
    await ensureSchemaReady();
    const mainConfig = await getSchoolConfig(idOrHash);
    if (!mainConfig) {
        throw new Error('Escola principal não encontrada.');
    }

    const pool = getCentralPool();
    const principalId = mainConfig.id_atendimento;
    const franqId = mainConfig.franquia_id || null;
    const rowId = parseInt(schoolRowId, 10);
    if (isNaN(rowId)) {
        throw new Error('Identificador de escola inválido.');
    }

    const [allScopeRows] = franqId
        ? await pool.execute(
            'SELECT * FROM franquia_escolas WHERE ((franquia_id IS NOT NULL AND franquia_id = ?) OR escola_principal_id = ?) ORDER BY id ASC',
            [franqId, principalId]
        )
        : await pool.execute(
            'SELECT * FROM franquia_escolas WHERE escola_principal_id = ? ORDER BY id ASC',
            [principalId]
        );

    const deletedRow = allScopeRows.find(r => r.id === rowId);
    if (!deletedRow) {
        throw new Error('Escola não encontrada na lista.');
    }

    const otherRows = allScopeRows.filter(r => r.id !== rowId);
    const deletedLinkedId = deletedRow.id_atendimento_vinculado || deletedRow.codigo_empresa || null;
    const isDeletingPrincipal = isUnitForPrincipal(deletedRow, mainConfig);

    if (isDeletingPrincipal && otherRows.length > 0) {
        const newPrincipalRowId = options.newPrincipalRowId ? parseInt(options.newPrincipalRowId, 10) : NaN;
        if (isNaN(newPrincipalRowId)) {
            throw new Error('Escolha outra escola da lista para se tornar a principal antes de excluir a escola principal.');
        }

        const newPrincipalRow = otherRows.find(r => r.id === newPrincipalRowId);
        if (!newPrincipalRow) {
            throw new Error('A escola selecionada para ser a nova principal não foi encontrada na lista.');
        }

        let newPrincipalId = newPrincipalRow.id_atendimento_vinculado || newPrincipalRow.codigo_empresa || null;
        if (!newPrincipalId && newPrincipalRow.cnpj) {
            const localByCnpj = await findLocalSchoolByCnpj(String(newPrincipalRow.cnpj).replace(/\D/g, ''));
            if (localByCnpj) newPrincipalId = localByCnpj.id_atendimento;
        }
        if (!newPrincipalId) {
            throw new Error('Não foi possível identificar o ID da escola selecionada para se tornar a principal.');
        }

        const newPrincipalHash = await ensurePrincipalConfigRow(newPrincipalRow, newPrincipalId, mainConfig);

        await pool.execute('DELETE FROM franquia_escolas WHERE id = ?', [rowId]);

        await pool.execute(
            'UPDATE escola_configs SET franquia_id = NULL, api_token = NULL, atendimento_numero = "", cadastro_interessados_link = "" WHERE id_atendimento = ?',
            [principalId]
        );

        const remainingIds = otherRows.map(r => r.id);
        const placeholders = remainingIds.map(() => '?').join(', ');
        await pool.execute(
            `UPDATE franquia_escolas SET escola_principal_id = ? WHERE id IN (${placeholders})`,
            [newPrincipalId, ...remainingIds]
        );

        if (franqId) {
            await pool.execute('UPDATE franquias SET escola_principal_id = ? WHERE id = ?', [newPrincipalId, franqId]);
            await pool.execute('UPDATE escola_configs SET franquia_id = ? WHERE id_atendimento = ?', [franqId, newPrincipalId]);
        }

        await invalidateFranchiseCaches(franqId, [principalId, mainConfig.hash, newPrincipalId, newPrincipalHash]);

        const nextMainConfig = await getSchoolConfig(newPrincipalId);
        const remainingForNew = await getManagedSchools(newPrincipalId, nextMainConfig, { skipLegacyMigration: true });
        const nextFranchiseId = await syncFranchiseRecord(nextMainConfig, remainingForNew);

        await invalidateFranchiseCaches(nextFranchiseId || franqId, [principalId, mainConfig.hash, newPrincipalId, newPrincipalHash]);

        return {
            config: await getSchoolConfig(newPrincipalId),
            principalChanged: true,
            newPrincipalId,
            newPrincipalHash
        };
    }

    await pool.execute('DELETE FROM franquia_escolas WHERE id = ?', [rowId]);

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

    if (isDeletingPrincipal) {
        mainConfig.api_token = '';
        await pool.execute(
            'UPDATE escola_configs SET api_token = NULL, atendimento_numero = "", cadastro_interessados_link = "" WHERE id_atendimento = ?',
            [principalId]
        );
    } else if (deletedLinkedId && deletedLinkedId !== principalId && franqId) {
        await pool.execute(
            'UPDATE escola_configs SET franquia_id = NULL, api_token = NULL WHERE id_atendimento = ? AND franquia_id = ?',
            [deletedLinkedId, franqId]
        );
    }

    const remaining = await getManagedSchools(principalId, mainConfig, { skipLegacyMigration: true });

    if (remaining.length === 1) {
        const only = remaining[0];
        if (only.escola_principal_id !== principalId) {
            await pool.execute('UPDATE franquia_escolas SET escola_principal_id = ? WHERE id = ?', [principalId, only.id]);
        }
        if (isUnitForPrincipal(only, mainConfig)) {
            await pool.execute(
                'UPDATE escola_configs SET api_token = ?, cadastro_interessados_link = ?, atendimento_numero = ? WHERE id_atendimento = ?',
                [only.api_token, only.cadastro_interessados_link || '', only.atendimento_numero || '', principalId]
            );
        }
    } else if (remaining.length === 0) {
        mainConfig.api_token = '';
        await pool.execute(
            'UPDATE escola_configs SET api_token = NULL, atendimento_numero = "", cadastro_interessados_link = "" WHERE id_atendimento = ?',
            [principalId]
        );
    }

    await syncFranchiseRecord(mainConfig, remaining);
    await invalidateFranchiseCaches(franqId, [principalId, mainConfig.hash, deletedLinkedId]);

    return {
        config: await getSchoolConfig(principalId),
        principalChanged: false,
        newPrincipalId: null,
        newPrincipalHash: null
    };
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
                    [parseInt(item.id, 10), franqId, principalId]
                )
                : await pool.execute(
                    'SELECT id, id_atendimento_vinculado, codigo_empresa FROM franquia_escolas WHERE id = ? AND escola_principal_id = ?',
                    [parseInt(item.id, 10), principalId]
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
        if (isUnitForPrincipal(only, mainConfig)) {
            await pool.execute(
                'UPDATE escola_configs SET api_token = ?, cadastro_interessados_link = ?, atendimento_numero = ? WHERE id_atendimento = ?',
                [only.api_token, only.cadastro_interessados_link || '', only.atendimento_numero || '', principalId]
            );
        }
    }

    const activeFranchiseId = await syncFranchiseRecord(mainConfig, managedSchools, nome_franquia);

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

async function findFranchiseContextForSchool(idAtendimento) {
    await ensureSchemaReady();
    const pool = getCentralPool();
    const schoolId = parseInt(idAtendimento, 10);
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

async function assignFranchiseIfUnset(idAtendimento, franquiaId) {
    const pool = getCentralPool();
    await pool.execute(
        'UPDATE escola_configs SET franquia_id = ? WHERE id_atendimento = ? AND franquia_id IS NULL',
        [franquiaId, idAtendimento]
    );
}

async function getAllSchools() {
    const pool = getCentralPool();
    const [rows] = await pool.execute('SELECT * FROM escola_configs');
    return rows;
}

async function getFranchiseSchools(currentHash) {
    const mainConfig = await getSchoolConfig(currentHash);
    if (!mainConfig) return [];

    if (mainConfig.is_demo) {
        return [{
            id: 0,
            schoolKey: DEMO_SCHOOL_HASH,
            hash: DEMO_SCHOOL_HASH,
            id_atendimento_vinculado: 0,
            nome_fantasia: mainConfig.nome_fantasia,
            api_token: mainConfig.api_token,
            cadastro_interessados_link: '',
            atendimento_numero: ''
        }];
    }

    const managed = await getManagedSchools(mainConfig.id_atendimento, mainConfig);
    const result = managed.map(m => ({
        id: m.id,
        schoolKey: `fe_${m.id}`,
        hash: mainConfig.hash,
        id_atendimento_vinculado: m.id_atendimento_vinculado || mainConfig.id_atendimento,
        nome_fantasia: m.nome_fantasia,
        api_token: m.api_token,
        portal_aluno_link: m.portal_aluno_link || buildDefaultPortalAlunoLink(m.id_atendimento_vinculado || mainConfig.id_atendimento),
        cadastro_interessados_link: m.cadastro_interessados_link || mainConfig.cadastro_interessados_link,
        atendimento_numero: m.atendimento_numero || ''
    }));

    if (mainConfig.franquia_id) {
        const pool = getCentralPool();
        const [rows] = await pool.execute(
            `SELECT ec.id_atendimento, ec.hash, ec.nome_fantasia, ec.cadastro_interessados_link, ec.atendimento_numero, ec.api_token
             FROM escola_configs ec
             WHERE ec.franquia_id = ? AND ec.status = 'ativo'`,
            [mainConfig.franquia_id]
        );

        const knownTokens = new Set(result.map(r => r.api_token).filter(Boolean));
        const knownLinkedIds = new Set(result.map(r => r.id_atendimento_vinculado).filter(Boolean));
        knownLinkedIds.add(mainConfig.id_atendimento);

        for (const school of rows) {
            const sibToken = (school.api_token || '').toString().trim();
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
                portal_aluno_link: buildDefaultPortalAlunoLink(school.id_atendimento),
                cadastro_interessados_link: (school.cadastro_interessados_link || '').toString().trim() || sibDefaultCrm,
                atendimento_numero: (school.atendimento_numero || '').toString().trim()
            });
        }
    }

    return result;
}

async function findLocalSchoolById(idAtendimento) {
    const pool = getCentralPool();
    const [rows] = await pool.execute(
        'SELECT id_atendimento, cnpj FROM escola_configs WHERE id_atendimento = ? LIMIT 1',
        [idAtendimento]
    );
    return rows[0] || null;
}

async function findLocalSchoolByCnpj(cleanCnpj) {
    const pool = getCentralPool();
    const [rows] = await pool.execute(
        "SELECT id_atendimento, cnpj FROM escola_configs WHERE REPLACE(REPLACE(REPLACE(REPLACE(cnpj, '.', ''), '/', ''), '-', ''), ' ', '') = ? LIMIT 1",
        [cleanCnpj]
    );
    return rows[0] || null;
}

async function isTokenUsedElsewhere(cleanToken, principalId, franqId = null) {
    if (!cleanToken) return false;
    const pool = getCentralPool();

    const [feRows] = franqId
        ? await pool.execute(
            `SELECT id FROM franquia_escolas
             WHERE api_token = ?
               AND escola_principal_id != ?
               AND (franquia_id IS NULL OR franquia_id != ?)
             LIMIT 1`,
            [cleanToken, principalId, franqId]
        )
        : await pool.execute(
            `SELECT id FROM franquia_escolas
             WHERE api_token = ?
               AND escola_principal_id != ?
             LIMIT 1`,
            [cleanToken, principalId]
        );
    if (feRows.length > 0) return true;

    const [ecRows] = franqId
        ? await pool.execute(
            `SELECT id_atendimento FROM escola_configs
             WHERE api_token = ?
               AND id_atendimento != ?
               AND (franquia_id IS NULL OR franquia_id != ?)
             LIMIT 1`,
            [cleanToken, principalId, franqId]
        )
        : await pool.execute(
            `SELECT id_atendimento FROM escola_configs
             WHERE api_token = ?
               AND id_atendimento != ?
             LIMIT 1`,
            [cleanToken, principalId]
        );
    return ecRows.length > 0;
}

async function findCentralClientsById(idAtendimento) {
    const dkPool = getDksoftPool();
    const [rows] = await dkPool.execute(
        'SELECT id_cliente, nome, cnpj, situacao, dkonline, dkapp FROM TCLIENTES WHERE id_cliente = ?',
        [idAtendimento]
    );
    return rows;
}

module.exports = {
    DEFAULT_VALIDADOR_CERTIFICADO_LINK,
    DEMO_SCHOOL_HASH,
    getDemoSchoolConfig,
    encryptId_portal_aluno,
    decryptId_portal_aluno,
    ensureSchemaReady,
    buildDefaultCadastroLink,
    buildDefaultPortalAlunoLink,
    maskToken,
    suggestFranchiseName,
    getManagedSchools,
    addManagedSchool,
    removeManagedSchool,
    updateManagedSchoolsAndFranchise,
    findFranchiseContextForSchool,
    assignFranchiseIfUnset,
    invalidateFranchiseCaches,
    getFranchisePeerIds,
    getSchoolConfig,
    saveSchoolConfig,
    invalidateCache,
    getAllSchools,
    getFranchiseSchools,
    findLocalSchoolById,
    findLocalSchoolByCnpj,
    isTokenUsedElsewhere,
    findCentralClientsById
};
