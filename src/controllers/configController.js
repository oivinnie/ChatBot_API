/**
 * DKSOFT Chatbot - ConfigController
 * Gerenciamento das configurações do chatbot e unidades da escola
 */

const schoolModel = require('../models/schoolModel');
const sessionModel = require('../models/sessionModel');
const dksoftApiService = require('../services/dksoftApiService');
const adminAuthService = require('../services/adminAuthService');
const { getClientLicenseError } = require('./schoolAuthController');

function sanitizeManagedSchool(s) {
    return {
        id: s.id,
        franquia_id: s.franquia_id || null,
        escola_principal_id: s.escola_principal_id,
        id_atendimento_vinculado: s.id_atendimento_vinculado || null,
        codigo_empresa: s.codigo_empresa || null,
        cnpj: s.cnpj || '',
        nome_fantasia: s.nome_fantasia || '',
        masked_token: schoolModel.maskToken(s.api_token),
        has_token: Boolean(s.api_token && String(s.api_token).trim()),
        portal_aluno_link: s.portal_aluno_link || '',
        cadastro_interessados_link: s.cadastro_interessados_link || '',
        atendimento_numero: s.atendimento_numero || ''
    };
}

function sanitizeManagedSchoolsList(list) {
    return Array.isArray(list) ? list.map(sanitizeManagedSchool) : [];
}

async function resolveSchoolIdFromEmpresa(empresa, mainConfig) {
    if (!empresa) return null;
    const directId = empresa.id_atendimento || empresa.id_cliente || empresa.codigo;
    const empresaCnpj = (empresa.cnpj || '').toString().trim();

    if (directId && /^\d+$/.test(String(directId))) {
        const numId = parseInt(directId, 10);
        try {
            const localMatch = await schoolModel.findLocalSchoolById(numId);
            if (localMatch) {
                return { id_atendimento: localMatch.id_atendimento, cnpj: empresaCnpj || localMatch.cnpj || '' };
            }
        } catch (localErr) {}

        return { id_atendimento: numId, cnpj: empresaCnpj };
    }

    const cleanCnpj = empresaCnpj.replace(/\D/g, '');
    if (cleanCnpj) {
        try {
            const localMatch = await schoolModel.findLocalSchoolByCnpj(cleanCnpj);
            if (localMatch) {
                return { id_atendimento: localMatch.id_atendimento, cnpj: empresaCnpj || localMatch.cnpj || '' };
            }
        } catch (localErr) {}
    }

    const nomeApi = (empresa.nome_fantasia || empresa.razao_social || '').toString().trim().toLowerCase();
    if (mainConfig && mainConfig.nome_fantasia && nomeApi && mainConfig.nome_fantasia.toString().trim().toLowerCase() === nomeApi) {
        return { id_atendimento: mainConfig.id_atendimento, cnpj: empresaCnpj || mainConfig.cnpj || '' };
    }

    return null;
}

async function getConfig(req, res) {
    const hash = (req.adminSession && req.adminSession.hash) || req.query.i || req.query.hash;
    try {
        if (hash) {
            const school = await schoolModel.getSchoolConfig(hash, { allowNumericId: false });
            if (!school) {
                return res.status(404).json({ error: 'SCHOOL_NOT_FOUND', message: 'Escola não encontrada.' });
            }

            if (!school.is_demo && school.id_atendimento && String(school.id_atendimento) !== '0' && school.hash !== 'teste0') {
                try {
                    const clients = await schoolModel.findCentralClientsById(school.id_atendimento);
                    if (clients && clients.length > 0) {
                        const licenseError = getClientLicenseError(clients[0]);
                        if (licenseError) {
                            return res.status(403).json({
                                success: false,
                                error: 'ACCESS_DENIED',
                                message: licenseError
                            });
                        }
                    }
                } catch (centralCheckErr) {
                    console.warn('[Config] Erro ao validar:', centralCheckErr.message);
                }
            }
            const sanitizedSchool = {
                id_atendimento: school.id_atendimento,
                hash: school.hash,
                cnpj: school.cnpj,
                nome_fantasia: school.nome_fantasia,
                nome_exibicao: school.nome_exibicao || school.nome_fantasia,
                is_franchise: !!school.is_franchise,
                nome_franquia: school.nome_franquia || '',
                suggested_nome_franquia: school.suggested_nome_franquia || '',
                schools: sanitizeManagedSchoolsList(school.schools),
                masked_token: schoolModel.maskToken(school.api_token),
                has_token: Boolean(school.api_token && String(school.api_token).trim()),
                portal_aluno_link: school.portal_aluno_link,
                cadastro_interessados_link: school.cadastro_interessados_link,
                validador_certificado_link: school.validador_certificado_link,
                theme: school.theme,
                emoji: school.emoji,
                show_financeiro: school.show_financeiro,
                show_boletim: school.show_boletim,
                show_validador: school.show_validador,
                show_plataforma: school.show_plataforma !== false,
                show_interessados: school.show_interessados,
                show_todas_parcelas: school.show_todas_parcelas,
                enviar_pix_copia_cola: Boolean(school.enviar_pix_copia_cola),
                atendimento_numero: school.atendimento_numero,
                widget_position: school.widget_position,
                widget_text: school.widget_text
            };
            return res.json(sanitizedSchool);
        }

        return res.json({
            api_token: '',
            is_franchise: false,
            nome_franquia: '',
            suggested_nome_franquia: '',
            schools: [],
            portal_aluno_link: '',
            cadastro_interessados_link: '',
            validador_certificado_link: schoolModel.DEFAULT_VALIDADOR_CERTIFICADO_LINK,
            theme: 'indigo',
            emoji: '🤖',
            show_financeiro: true,
            show_boletim: true,
            show_validador: true,
            show_plataforma: true,
            show_interessados: true,
            show_todas_parcelas: true,
            enviar_pix_copia_cola: false,
            atendimento_numero: '',
            widget_position: 'right'
        });
    } catch (err) {
        console.error('Erro ao buscar configuração:', err);
        return res.status(500).json({ error: 'Erro interno ao buscar as configurações.' });
    }
}

async function addSchool(req, res) {
    const hashParam = (req.adminSession && req.adminSession.hash) || req.body.i || req.body.hash;
    const { api_token, cadastro_interessados_link, atendimento_numero } = req.body;

    if (!hashParam) {
        return res.status(400).json({ success: false, error: 'O código da escola é obrigatório.' });
    }

    const cleanToken = (api_token || '').toString().trim();
    if (!cleanToken) {
        return res.status(400).json({ success: false, error: 'Informe o Token da API DKSOFT.' });
    }

    try {
        const mainConfig = await schoolModel.getSchoolConfig(hashParam);
        if (!mainConfig) {
            return res.status(404).json({ success: false, error: 'Escola principal não encontrada.' });
        }

        const empresa = await dksoftApiService.getEmpresa(cleanToken);
        if (!empresa || (!empresa.codigo && !empresa.nome_fantasia && !empresa.razao_social)) {
            return res.status(400).json({
                success: false,
                error: 'DK-TOKEN inválido ou empresa não localizada.'
            });
        }

        if (typeof dksoftApiService.validateTokenPermissions === 'function') {
            const permCheck = await dksoftApiService.validateTokenPermissions(cleanToken, {
                skipEmpresa: true,
                empresa,
                timeout: 10000
            });
            if (!permCheck.valid) {
                return res.status(400).json({
                    success: false,
                    status: permCheck.status || 'missing_permissions',
                    missingRoutes: permCheck.missingRoutes || [],
                    error: permCheck.message || 'Este token não possui todas as permissões necessárias na API DKSOFT. Entre em contato com o suporte DKSoft.'
                });
            }
        }

        const nomeFantasia = (empresa.nome_fantasia || empresa.razao_social || `Empresa ${empresa.codigo}`).toString().trim();
        const codigoEmpresa = empresa.codigo ? parseInt(empresa.codigo, 10) : null;
        const resolved = await resolveSchoolIdFromEmpresa(empresa, mainConfig);
        const linkedId = resolved ? resolved.id_atendimento : null;
        const empresaCnpj = ((empresa.cnpj || (resolved && resolved.cnpj) || '')).toString().trim();

        const updatedConfig = await schoolModel.addManagedSchool(hashParam, {
            api_token: cleanToken,
            nome_fantasia: nomeFantasia,
            codigo_empresa: codigoEmpresa,
            cnpj: empresaCnpj,
            id_atendimento_vinculado: linkedId,
            cadastro_interessados_link,
            atendimento_numero
        });

        dksoftApiService.markTokenHealth(cleanToken, {
            valid: true,
            status: 'online',
            message: 'Conexão, token e permissões válidos.'
        });
        await sessionModel.clearOptionsCache(updatedConfig, hashParam);
        await sessionModel.clearSchoolSessions(updatedConfig, hashParam);

        return res.json({
            success: true,
            message: `Escola "${nomeFantasia}" validada e adicionada com sucesso!`,
            is_franchise: !!updatedConfig.is_franchise,
            nome_franquia: updatedConfig.nome_franquia || '',
            suggested_nome_franquia: updatedConfig.suggested_nome_franquia || '',
            schools: sanitizeManagedSchoolsList(updatedConfig.schools)
        });
    } catch (err) {
        console.error('Erro ao validar/adicionar escola:', err);
        return res.status(400).json({
            success: false,
            error: err.message || 'Falha ao validar o token da API DKSOFT.'
        });
    }
}

async function checkSchoolsHealth(req, res) {
    const hashParam = (req.adminSession && req.adminSession.hash) || req.query.i || req.query.hash;
    if (!hashParam) {
        return res.status(400).json({ success: false, error: 'O código da escola é obrigatório.' });
    }

    try {
        const config = await schoolModel.getSchoolConfig(hashParam);
        if (!config) {
            return res.status(404).json({ success: false, error: 'Escola principal não encontrada.' });
        }

        let apiHealthy = false;
        let healthError = '';
        try {
            const health = await dksoftApiService.checkHealth({ timeout: 5000 });
            apiHealthy = Boolean(health && health.status !== 'erro');
        } catch (err) {
            healthError = err.message || 'API DKSOFT indisponível.';
        }

        const schools = Array.isArray(config.schools) ? config.schools : [];
        const entries = [];
        for (const school of schools) {
            if (!apiHealthy) {
                if (school && school.api_token) {
                    dksoftApiService.markTokenHealth(school.api_token, {
                        valid: false,
                        status: 'api_offline',
                        message: healthError || 'API DKSOFT indisponível.',
                        ttl: dksoftApiService.TOKEN_OFFLINE_COOLDOWN_MS
                    });
                }
                entries.push([String(school.id), {
                    valid: false,
                    apiHealthy: false,
                    status: 'api_offline',
                    missingRoutes: [],
                    message: healthError || 'API DKSOFT indisponível.'
                }]);
                continue;
            }
            const result = await dksoftApiService.testSchoolConnection(school.api_token, {
                skipHealthCheck: true,
                timeout: 10000
            });
            entries.push([String(school.id), {
                valid: result.valid,
                apiHealthy: true,
                status: result.status,
                missingRoutes: result.missingRoutes || [],
                message: result.message
            }]);
        }

        const results = Object.fromEntries(entries);
        return res.json({ success: true, apiHealthy, results });
    } catch (err) {
        console.error('Erro ao testar saúde das escolas:', err);
        return res.status(500).json({ success: false, error: 'Erro ao verificar a conexão das escolas.' });
    }
}

async function testSchoolToken(req, res) {
    const hashParam = (req.adminSession && req.adminSession.hash) || (req.body && (req.body.i || req.body.hash)) || req.query.i || req.query.hash;
    const { schoolId } = req.params;

    if (!hashParam) {
        return res.status(400).json({ success: false, error: 'O código da escola é obrigatório.' });
    }

    try {
        const config = await schoolModel.getSchoolConfig(hashParam);
        if (!config) {
            return res.status(404).json({ success: false, error: 'Escola principal não encontrada.' });
        }

        const schools = Array.isArray(config.schools) ? config.schools : [];
        const target = schools.find(s => String(s.id) === String(schoolId));
        if (!target) {
            return res.status(404).json({ success: false, error: 'Escola não encontrada na lista.' });
        }

        const testRes = await dksoftApiService.testSchoolConnection(target.api_token, { timeout: 10000 });
        return res.json({
            success: true,
            schoolId: target.id,
            nome_fantasia: target.nome_fantasia,
            valid: testRes.valid,
            apiHealthy: testRes.apiHealthy,
            status: testRes.status,
            missingRoutes: testRes.missingRoutes || [],
            message: testRes.message
        });
    } catch (err) {
        console.error('Erro ao testar token da escola:', err);
        return res.status(500).json({ success: false, valid: false, error: err.message || 'Erro ao testar token da escola.' });
    }
}

async function removeSchool(req, res) {
    const hashParam = (req.adminSession && req.adminSession.hash) || req.query.i || req.query.hash || (req.body && (req.body.i || req.body.hash));
    const newPrincipalRowId = req.query.newPrincipalRowId || (req.body && req.body.newPrincipalRowId) || null;
    const { schoolId } = req.params;

    if (!hashParam) {
        return res.status(400).json({ success: false, error: 'O código da escola principal é obrigatório.' });
    }

    try {
        const prevConfig = await schoolModel.getSchoolConfig(hashParam);
        const removedUnit = prevConfig && Array.isArray(prevConfig.schools)
            ? prevConfig.schools.find(s => String(s.id) === String(schoolId))
            : null;
        const result = await schoolModel.removeManagedSchool(hashParam, schoolId, { newPrincipalRowId });
        const updatedConfig = result.config;

        if (removedUnit && removedUnit.api_token) {
            dksoftApiService.clearTokenHealth(removedUnit.api_token);
        }
        if (prevConfig && prevConfig.api_token && (!updatedConfig || updatedConfig.api_token !== prevConfig.api_token)) {
            dksoftApiService.clearTokenHealth(prevConfig.api_token);
        }

        await sessionModel.clearOptionsCache(prevConfig, hashParam);
        await sessionModel.clearOptionsCache(updatedConfig);
        await sessionModel.clearSchoolSessions(prevConfig, hashParam);
        await sessionModel.clearSchoolSessions(updatedConfig);

        if (result.principalChanged && result.newPrincipalId && result.newPrincipalHash) {
            await adminAuthService.issueAdminSession(req, res, {
                id_atendimento: result.newPrincipalId,
                hash: result.newPrincipalHash,
                origin: 'admin',
                revokeCurrent: true
            });
        }

        return res.json({
            success: true,
            message: result.principalChanged
                ? `Escola removida e "${updatedConfig.nome_fantasia || result.newPrincipalId}" definida como nova escola principal.`
                : 'Escola removida da lista.',
            principalChanged: !!result.principalChanged,
            newPrincipalId: result.newPrincipalId || null,
            newPrincipalHash: result.newPrincipalHash || null,
            is_franchise: !!updatedConfig.is_franchise,
            nome_franquia: updatedConfig.nome_franquia || '',
            suggested_nome_franquia: updatedConfig.suggested_nome_franquia || '',
            schools: sanitizeManagedSchoolsList(updatedConfig.schools)
        });
    } catch (err) {
        console.error('Erro ao remover escola:', err);
        return res.status(400).json({ success: false, error: err.message || 'Erro ao excluir escola.' });
    }
}

async function saveConfig(req, res) {
    const hashParam = (req.adminSession && req.adminSession.hash) || req.body.i || req.body.hash;
    const {
        api_token,
        nome_franquia,
        schools,
        portal_aluno_link,
        cadastro_interessados_link,
        validador_certificado_link,
        theme,
        emoji,
        show_financeiro,
        show_boletim,
        show_validador,
        show_plataforma,
        show_interessados,
        show_todas_parcelas,
        enviar_pix_copia_cola,
        atendimento_numero,
        widget_position,
        widget_text
    } = req.body;

    if (!hashParam) {
        return res.status(400).json({ error: 'O id da escola é obrigatório.' });
    }

    try {
        const config = await schoolModel.getSchoolConfig(hashParam);
        if (!config) {
            return res.status(404).json({ error: 'Escola não encontrada. Por favor, faça a validação primeiro.' });
        }

        const configData = {
            id_atendimento: config.id_atendimento,
            hash: config.hash || hashParam,
            cnpj: config.cnpj,
            nome_fantasia: config.nome_fantasia,
            portal_aluno_link: portal_aluno_link ? portal_aluno_link.trim() : '',
            cadastro_interessados_link: cadastro_interessados_link !== undefined ? cadastro_interessados_link.trim() : (config.cadastro_interessados_link || ''),
            validador_certificado_link: schoolModel.DEFAULT_VALIDADOR_CERTIFICADO_LINK,
            theme: theme || 'indigo',
            emoji: emoji || '🤖',
            show_financeiro: show_financeiro !== false,
            show_boletim: show_boletim !== false,
            show_validador: show_validador !== false,
            show_plataforma: (show_plataforma !== undefined ? show_plataforma !== false : (req.body.show_portal_aluno !== undefined ? req.body.show_portal_aluno !== false : (config.show_plataforma !== false))),
            show_interessados: show_interessados !== false,
            show_todas_parcelas: show_todas_parcelas !== false,
            enviar_pix_copia_cola: Boolean(enviar_pix_copia_cola),
            atendimento_numero: atendimento_numero !== undefined ? atendimento_numero : (config.atendimento_numero || ''),
            widget_position: widget_position || 'right',
            widget_text: widget_text || 'Posso ajudar?'
        };

        if (api_token !== undefined) {
            const cleanBodyToken = (api_token || '').toString().trim();
            if (cleanBodyToken && await schoolModel.isTokenUsedElsewhere(cleanBodyToken, config.id_atendimento, config.franquia_id || null)) {
                return res.status(400).json({
                    success: false,
                    error: 'Token já utilizado, solicite outro ao suporte'
                });
            }
            if (cleanBodyToken && typeof dksoftApiService.validateTokenPermissions === 'function') {
                const permCheck = await dksoftApiService.validateTokenPermissions(cleanBodyToken, { timeout: 10000 });
                if (!permCheck.valid) {
                    return res.status(400).json({
                        success: false,
                        status: permCheck.status || 'missing_permissions',
                        missingRoutes: permCheck.missingRoutes || [],
                        error: permCheck.message || 'Este token não possui todas as permissões necessárias na API DKSOFT. Entre em contato com o suporte DKSoft.'
                    });
                }
            }
            configData.api_token = cleanBodyToken;
        }

        const cleanNomeFranquia = (nome_franquia !== undefined && nome_franquia !== null)
            ? String(nome_franquia).trim().slice(0, 20)
            : undefined;

        await schoolModel.saveSchoolConfig(configData);
        await schoolModel.updateManagedSchoolsAndFranchise(hashParam, {
            nome_franquia: cleanNomeFranquia,
            schools,
            sharedConfig: configData
        });

        if (api_token !== undefined && config.api_token && config.api_token !== configData.api_token) {
            dksoftApiService.clearTokenHealth(config.api_token);
        }

        const freshConfig = await schoolModel.getSchoolConfig(hashParam);
        await sessionModel.clearOptionsCache(freshConfig, hashParam);
        if (api_token !== undefined) {
            await sessionModel.clearSchoolSessions(freshConfig, hashParam);
        }

        return res.json({
            success: true,
            message: 'Configurações gravadas com sucesso!',
            is_franchise: !!(freshConfig && freshConfig.is_franchise),
            nome_franquia: (freshConfig && freshConfig.nome_franquia) || '',
            suggested_nome_franquia: (freshConfig && freshConfig.suggested_nome_franquia) || '',
            schools: sanitizeManagedSchoolsList(freshConfig && freshConfig.schools)
        });
    } catch (err) {
        console.error('Erro ao salvar configuração:', err);
        return res.status(500).json({ error: err.message || 'Erro interno ao salvar as configurações.' });
    }
}

module.exports = {
    getConfig,
    addSchool,
    checkSchoolsHealth,
    testSchoolToken,
    removeSchool,
    saveConfig
};
