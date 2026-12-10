const mysql = require('mysql2/promise');
require('./src/config/env');
const { encryptId_portal_aluno, decryptId_portal_aluno } = require('./src/services/cryptoService');

async function main() {
    const connection = await mysql.createConnection({
        host: process.env.CENTRAL_DB_HOST,
        port: parseInt(process.env.CENTRAL_DB_PORT) || 3306,
        user: process.env.CENTRAL_DB_USER,
        password: process.env.CENTRAL_DB_PASSWORD,
        database: process.env.CENTRAL_DB_NAME
    });

    try {
        console.log(`Connecting to database at ${process.env.CENTRAL_DB_HOST}...`);
        
        console.log('Checking if table franquias exists...');
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS franquias (
                id INT AUTO_INCREMENT PRIMARY KEY,
                nome VARCHAR(150) DEFAULT NULL,
                dia_vencimento INT DEFAULT NULL,
                escola_principal_id INT DEFAULT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
        `);
        console.log('Table franquias checked/created successfully.');

        console.log('Checking columns of table franquias...');
        const [franquiaCols] = await connection.execute('SHOW COLUMNS FROM franquias');
        const franquiaColNames = franquiaCols.map(c => c.Field);

        const nomeCol = franquiaCols.find(c => c.Field === 'nome');
        if (nomeCol && nomeCol.Null === 'NO') {
            console.log('Allowing NULL for franquias.nome...');
            await connection.execute('ALTER TABLE franquias MODIFY COLUMN nome VARCHAR(150) DEFAULT NULL');
        }

        if (!franquiaColNames.includes('dia_vencimento')) {
            console.log('Adding column dia_vencimento to franquias...');
            await connection.execute('ALTER TABLE franquias ADD COLUMN dia_vencimento INT DEFAULT NULL AFTER nome');
            console.log('Column dia_vencimento added to franquias successfully.');
        }

        if (!franquiaColNames.includes('escola_principal_id')) {
            console.log('Adding column escola_principal_id to franquias...');
            await connection.execute('ALTER TABLE franquias ADD COLUMN escola_principal_id INT DEFAULT NULL AFTER dia_vencimento');
            try {
                await connection.execute('ALTER TABLE franquias ADD CONSTRAINT fk_franquias_escola_principal FOREIGN KEY (escola_principal_id) REFERENCES escola_configs (id_atendimento) ON DELETE CASCADE');
            } catch (fkErr) {
                console.error('Error adding fk_franquias_escola_principal:', fkErr.message);
            }
            console.log('Column escola_principal_id added to franquias successfully.');
        }

        if (!franquiaColNames.includes('created_at')) {
            console.log('Adding column created_at to franquias...');
            await connection.execute('ALTER TABLE franquias ADD COLUMN created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
            console.log('Column created_at added to franquias successfully.');
        }

        console.log('Checking columns of escola_configs...');
        const [columns] = await connection.execute('SHOW COLUMNS FROM escola_configs');
        const columnNames = columns.map(c => c.Field);
        
        if (!columnNames.includes('franquia_id')) {
            console.log('Adding column franquia_id...');
            await connection.execute('ALTER TABLE escola_configs ADD COLUMN franquia_id INT DEFAULT NULL AFTER status');
            console.log('Column franquia_id added successfully.');
            
            console.log('Adding foreign key constraint fk_escola_configs_franquia...');
            try {
                await connection.execute('ALTER TABLE escola_configs ADD CONSTRAINT fk_escola_configs_franquia FOREIGN KEY (franquia_id) REFERENCES franquias (id) ON DELETE SET NULL');
                console.log('Foreign key constraint added successfully.');
            } catch (fkErr) {
                console.error('Error adding foreign key constraint:', fkErr.message);
            }
        } else {
            console.log('Column franquia_id already exists.');
        }
        
        if (!columnNames.includes('api_token')) {
            console.log('Adding column api_token...');
            await connection.execute('ALTER TABLE escola_configs ADD COLUMN api_token VARCHAR(255) DEFAULT NULL');
            console.log('Column api_token added successfully.');
        } else {
            console.log('Column api_token already exists.');
        }

        if (!columnNames.includes('show_todas_parcelas')) {
            console.log('Adding column show_todas_parcelas...');
            await connection.execute('ALTER TABLE escola_configs ADD COLUMN show_todas_parcelas TINYINT(1) DEFAULT 1');
            console.log('Column show_todas_parcelas added successfully.');
        } else {
            console.log('Column show_todas_parcelas already exists.');
        }

        if (!columnNames.includes('show_plataforma')) {
            console.log('Adding column show_plataforma...');
            await connection.execute('ALTER TABLE escola_configs ADD COLUMN show_plataforma TINYINT(1) DEFAULT 1');
            console.log('Column show_plataforma added successfully.');
        } else {
            console.log('Column show_plataforma already exists.');
        }

        if (!columnNames.includes('enviar_pix_copia_cola')) {
            console.log('Adding column enviar_pix_copia_cola...');
            await connection.execute('ALTER TABLE escola_configs ADD COLUMN enviar_pix_copia_cola TINYINT(1) DEFAULT 0');
            console.log('Column enviar_pix_copia_cola added successfully.');
        } else {
            console.log('Column enviar_pix_copia_cola already exists.');
        }

        console.log('Checking if table auth_sessions exists...');
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS auth_sessions (
                id BIGINT AUTO_INCREMENT PRIMARY KEY,
                session_id VARCHAR(64) NOT NULL UNIQUE,
                token_hash CHAR(64) NOT NULL UNIQUE,
                id_atendimento INT NOT NULL,
                school_hash VARCHAR(64) NOT NULL,
                origin VARCHAR(20) NOT NULL DEFAULT 'admin',
                ip_address VARCHAR(64) DEFAULT NULL,
                user_agent VARCHAR(255) DEFAULT NULL,
                revoked TINYINT(1) NOT NULL DEFAULT 0,
                revoked_reason VARCHAR(100) DEFAULT NULL,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                expires_at DATETIME NOT NULL,
                INDEX idx_auth_sessions_school (id_atendimento, revoked),
                INDEX idx_auth_sessions_expires (expires_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
        `);
        console.log('Table auth_sessions checked/created successfully.');

        if (!columnNames.includes('enviar_pix_copia_cola')) {
            console.log('Adding column enviar_pix_copia_cola...');
            await connection.execute('ALTER TABLE escola_configs ADD COLUMN enviar_pix_copia_cola TINYINT(1) DEFAULT 0');
            console.log('Column enviar_pix_copia_cola added successfully.');
        } else {
            console.log('Column enviar_pix_copia_cola already exists.');
        }

        console.log('Checking if table franquia_escolas exists...');
        await connection.execute(`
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
        console.log('Table franquia_escolas checked/created successfully.');

        console.log('Migrating existing escola_configs tokens to franquia_escolas...');
        const [existingConfigs] = await connection.execute(
            'SELECT id_atendimento, franquia_id, cnpj, nome_fantasia, api_token, cadastro_interessados_link, atendimento_numero FROM escola_configs'
        );
        for (const cfg of existingConfigs) {
            const token = (cfg.api_token || '').toString().trim();
            if (!token) continue;
            const defaultLink = `https://appdksoft.com.br/leads/?i=${encryptId_portal_aluno(cfg.id_atendimento)}`;
            const cadastroLink = (cfg.cadastro_interessados_link || '').toString().trim() || defaultLink;
            const atendNum = (cfg.atendimento_numero || '').toString().trim() || null;
            await connection.execute(`
                INSERT IGNORE INTO franquia_escolas (
                    franquia_id, escola_principal_id, id_atendimento_vinculado,
                    codigo_empresa, cnpj, nome_fantasia, api_token, cadastro_interessados_link, atendimento_numero
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                cfg.franquia_id || null,
                cfg.id_atendimento,
                cfg.id_atendimento,
                cfg.id_atendimento,
                cfg.cnpj || null,
                cfg.nome_fantasia || `Escola ${cfg.id_atendimento}`,
                token,
                cadastroLink,
                atendNum
            ]);
        }

        console.log('Checking franquia_escolas for unlinked codigo_empresa...');
        const [unlinkedRows] = await connection.execute(
            'SELECT id, escola_principal_id, codigo_empresa, cnpj, cadastro_interessados_link FROM franquia_escolas WHERE id_atendimento_vinculado IS NULL AND codigo_empresa IS NOT NULL'
        );
        if (unlinkedRows.length > 0) {
            let dkConn = null;
            if (process.env.DKSOFT_DB_HOST && process.env.DKSOFT_DB_USER && process.env.DKSOFT_DB_PASSWORD && process.env.DKSOFT_DB_NAME) {
                try {
                    dkConn = await mysql.createConnection({
                        host: process.env.DKSOFT_DB_HOST,
                        port: parseInt(process.env.DKSOFT_DB_PORT || '3306', 10),
                        user: process.env.DKSOFT_DB_USER,
                        password: process.env.DKSOFT_DB_PASSWORD,
                        database: process.env.DKSOFT_DB_NAME,
                        connectTimeout: 4000
                    });
                } catch (dkErr) {
                    console.warn('Could not connect to dksoft19 for backfill (skipping remote lookup):', dkErr.message);
                }
            } else {
                console.warn('DKSOFT_DB_* environment variables not set (skipping remote lookup).');
            }

            for (const row of unlinkedRows) {
                let resolvedId = null;
                let resolvedCnpj = row.cnpj || null;

                const [localMatch] = await connection.execute(
                    'SELECT id_atendimento, cnpj FROM escola_configs WHERE id_atendimento = ? LIMIT 1',
                    [row.codigo_empresa]
                );
                if (localMatch.length > 0) {
                    resolvedId = localMatch[0].id_atendimento;
                    resolvedCnpj = resolvedCnpj || localMatch[0].cnpj;
                } else if (dkConn) {
                    const [dkMatch] = await dkConn.execute(
                        'SELECT id_cliente, cnpj FROM TCLIENTES WHERE id_cliente = ? LIMIT 1',
                        [row.codigo_empresa]
                    );
                    if (dkMatch.length > 0) {
                        resolvedId = dkMatch[0].id_cliente;
                        resolvedCnpj = resolvedCnpj || dkMatch[0].cnpj;
                    }
                }

                if (resolvedId) {
                    let nextLink = row.cadastro_interessados_link;
                    if (nextLink && nextLink.includes('appdksoft.com.br/leads/?i=')) {
                        const iParam = nextLink.split('?i=')[1] || '';
                        const decId = decryptId_portal_aluno(iParam);
                        if (decId && parseInt(decId) === row.escola_principal_id && resolvedId !== row.escola_principal_id) {
                            nextLink = `https://appdksoft.com.br/leads/?i=${encryptId_portal_aluno(resolvedId)}`;
                        }
                    }
                    await connection.execute(
                        'UPDATE franquia_escolas SET id_atendimento_vinculado = ?, cnpj = COALESCE(cnpj, ?), cadastro_interessados_link = ? WHERE id = ?',
                        [resolvedId, resolvedCnpj, nextLink, row.id]
                    );
                }
            }
            if (dkConn) await dkConn.end();
        }

        console.log('Database migration completed.');
    } catch (err) {
        console.error('Error migrating database:', err);
    } finally {
        await connection.end();
    }
}

main();
