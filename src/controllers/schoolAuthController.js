/**
 * DKSOFT Chatbot - SchoolAuthController
 * Validação e acesso da escola ao painel administrativo
 */

const crypto = require('crypto');
const schoolModel = require('../models/schoolModel');
const whatsappService = require('../services/whatsappService');
const adminAuthService = require('../services/adminAuthService');

const SCHOOL_ACCESS_ERRORS = {
    NOT_FOUND: 'ID da escola não localizado.',
    INVALID_DOC: 'CPF/CNPJ incorreto. Preencha como está no menu "Configurações -> Dados da Empresa" do DKSoft. \n\nSe tiver dúvidas, entre em contato com o suporte.',
    CB001: 'Licença inativa, não foi possível entrar. Entre em contato com o suporte. (Código CB001)',
    CB002: 'DK WhatsApp inativo, não foi possível entrar. Entre em contato com o suporte. (Código CB002)',
    CB003: 'Licença local, não foi possível entrar. Entre em contato com o suporte. (Código CB003)'
};

function stripMask(value) {
    return String(value || '').replace(/\D/g, '');
}

function getClientLicenseError(client) {
    if (!client) return null;

    const situacao = (client.situacao || '').toString().trim().toUpperCase();
    if (situacao !== 'A') {
        return SCHOOL_ACCESS_ERRORS.CB001;
    }

    const dkzapStatus = (client.dkzap_status || '').toString().trim();
    if (dkzapStatus.toLowerCase() !== 'ativo') {
        return SCHOOL_ACCESS_ERRORS.CB002;
    }

    const dkapp = (client.dkonline || '').toString().trim().toUpperCase();
    if (dkapp !== 'S') {
        return SCHOOL_ACCESS_ERRORS.CB003;
    }

    return null;
}

async function validateSchoolCentral(id_atendimento, docInput) {
    const cleanInputDoc = stripMask(docInput);
    const rows = await schoolModel.findCentralClientsById(id_atendimento);

    if (rows.length === 0) {
        throw new Error(SCHOOL_ACCESS_ERRORS.NOT_FOUND);
    }

    const client = rows[0];
    const licenseError = getClientLicenseError(client);
    if (licenseError) {
        throw new Error(licenseError);
    }

    const situacao = (client.situacao || '').toString().trim().toUpperCase();
    const dkzap_status = (client.dkzap_status || '').toString().trim();
    const dkapp = (client.dkapp || '').toString().trim().toUpperCase();

    const matchedClient = cleanInputDoc
        ? rows.find(r => stripMask(r.cnpj) === cleanInputDoc)
        : null;

    if (!matchedClient) {
        throw new Error(SCHOOL_ACCESS_ERRORS.INVALID_DOC);
    }

    return {
        id_cliente: matchedClient.id_cliente,
        nome_fantasia: matchedClient.nome ? matchedClient.nome.toString().trim() : '',
        id_atendimento: matchedClient.id_cliente,
        cnpj: matchedClient.cnpj ? matchedClient.cnpj.toString().trim() : cleanInputDoc,
        situacao,
        dkzap_status,
        dkapp
    };
}

async function validateSchool(req, res) {
    const { id_atendimento, cnpj } = req.body || {};
    const rawDoc = cnpj !== undefined ? cnpj : (req.body && req.body.cpf_cnpj);
    if (!id_atendimento || !rawDoc) {
        return res.status(400).json({ error: 'ID da escola e CPF/CNPJ são obrigatórios.' });
    }

    const cleanInputDoc = stripMask(rawDoc);
    if (!cleanInputDoc) {
        return res.status(400).json({ error: 'CPF/CNPJ inválido.' });
    }

    try {
        const schoolDetails = await validateSchoolCentral(id_atendimento.trim(), cleanInputDoc);

        let existingConfig = null;
        try {
            existingConfig = await schoolModel.getSchoolConfig(id_atendimento.trim());
        } catch (localCheckErr) {
            console.warn('[Validation] Erro ao buscar configuração local da escola:', localCheckErr.message);
        }

        const hash = (existingConfig && existingConfig.hash)
            ? existingConfig.hash
            : crypto
                .createHash('sha256')
                .update(schoolDetails.id_atendimento + '_' + schoolDetails.nome_fantasia + '_' + cleanInputDoc)
                .digest('hex');

        if (!existingConfig) {
            existingConfig = await schoolModel.getSchoolConfig(hash);
        }

        const configData = existingConfig ? {
            ...existingConfig,
            id_atendimento: schoolDetails.id_cliente,
            hash: hash,
            cnpj: existingConfig.cnpj || schoolDetails.cnpj || cleanInputDoc,
            nome_fantasia: schoolDetails.nome_fantasia
        } : {
            id_atendimento: schoolDetails.id_cliente,
            hash: hash,
            cnpj: schoolDetails.cnpj || cleanInputDoc,
            nome_fantasia: schoolDetails.nome_fantasia,
            portal_aluno_link: schoolModel.buildDefaultPortalAlunoLink(schoolDetails.id_cliente),
            validador_certificado_link: schoolModel.DEFAULT_VALIDADOR_CERTIFICADO_LINK,
            theme: 'indigo',
            emoji: '🤖',
            show_financeiro: true,
            show_horarios: true,
            show_boletim: true,
            show_plataforma: true,
            show_conteudo: true,
            show_validador: true,
            show_interessados: true,
            show_todas_parcelas: true,
            enviar_pix_copia_cola: false,
            widget_position: 'right',
            widget_text: 'Posso ajudar?',
            cadastro_interessados_link: '',
            atendimento_numero: ''
        };

        await schoolModel.saveSchoolConfig(configData);

        await schoolModel.getSchoolConfig(hash);
        whatsappService.ensureDisconnectedStatus(hash);

        const issuedSession = await adminAuthService.issueAdminSession(req, res, {
            id_atendimento: schoolDetails.id_atendimento,
            hash,
            origin: 'admin',
            revokeCurrent: true
        });

        return res.json({
            success: true,
            id_atendimento: schoolDetails.id_atendimento,
            nome_fantasia: schoolDetails.nome_fantasia,
            hash: hash,
            session_id: issuedSession.session_id,
            session_expires_at: issuedSession.expires_at
        });
    } catch (err) {
        console.error('Erro na validação da escola:', err);

        const customMessages = Object.values(SCHOOL_ACCESS_ERRORS);
        const isCustom = err && err.message && (
            customMessages.includes(err.message) ||
            err.message.includes('CB001') ||
            err.message.includes('CB002') ||
            err.message.includes('CB003') ||
            err.message.includes('Acesso não permitido')
        );
        const errorMsg = isCustom
            ? err.message
            : 'Confira as informações preenchidas e tente novamente.';
        return res.status(400).json({ success: false, error: errorMsg });
    }
}

async function getSessionStatus(req, res) {
    const check = await adminAuthService.verifyActiveSession(req);
    if (!check.valid || !check.session) {
        if (check.hadCookie) {
            adminAuthService.clearAdminSessionCookie(res, req);
        }
        return res.json({
            authenticated: false,
            relogin_required: true,
            reason: check.reason || 'NO_TOKEN'
        });
    }
    return res.json({
        authenticated: true,
        relogin_required: false,
        id_atendimento: check.session.sid,
        session_id: check.session.jti,
        expires_at: check.session.expiresAt
    });
}

async function logoutSchool(req, res) {
    try {
        await adminAuthService.revokeSessionByRequest(req, 'logout');
    } catch (err) {
        console.warn('[Logout] Aviso ao revogar sessão no banco:', err.message);
    }
    adminAuthService.clearAdminSessionCookie(res, req);
    return res.json({ success: true });
}

async function revokeSchoolSessions(req, res) {
    const body = req.body || {};
    try {
        const result = await adminAuthService.revokeSessions({
            sessionId: body.session_id || '',
            sessionToken: body.session_token || '',
            idAtendimento: body.id_atendimento !== undefined ? body.id_atendimento : body.id_escola,
            scope: body.scope || 'all',
            revokeAll: body.revoke_all === true || body.revoke_all === 'true' || body.revoke_all === 1,
            reason: body.reason || 'forced_relogin'
        });
        return res.json({
            success: true,
            revoked_count: result.revokedCount,
            message: 'Sessões encerradas com sucesso. Novo login será exigido.'
        });
    } catch (err) {
        return res.status(400).json({
            success: false,
            error: err.message || 'Falha ao revogar sessões.'
        });
    }
}

module.exports = {
    SCHOOL_ACCESS_ERRORS,
    getClientLicenseError,
    validateSchool,
    getSessionStatus,
    logoutSchool,
    revokeSchoolSessions,
    validateSchoolCentral,
    stripMask
};
