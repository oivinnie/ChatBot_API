/**
 * DKSOFT Chatbot - SchoolAuthController
 * Validação e acesso da escola ao painel administrativo
 */

const crypto = require('crypto');
const schoolModel = require('../models/schoolModel');
const whatsappService = require('../services/whatsappService');
const adminAuthService = require('../services/adminAuthService');

function stripMask(value) {
    return String(value || '').replace(/\D/g, '');
}

async function validateSchoolCentral(id_atendimento, docInput) {
    const cleanInputDoc = stripMask(docInput);
    const rows = await schoolModel.findCentralClientsById(id_atendimento);

    if (rows.length === 0) {
        throw new Error('ID da escola não localizado.');
    }

    const client = rows[0];
    const situacao = (client.situacao || '').toString().trim().toUpperCase();
    if (situacao !== 'A') {
        throw new Error('Não foi possível entrar. Entre em contato com o suporte. (Código CB001)');
    }

    const dkonline = (client.dkonline || '').toString().trim().toUpperCase();
    if (dkonline !== 'S') {
        throw new Error('Não foi possível entrar. Entre em contato com o suporte. (Código CB002)');
    }

    const dkapp = (client.dkapp || '').toString().trim().toUpperCase();
    if (dkapp !== 'S') {
        throw new Error('Não foi possível entrar. Entre em contato com o suporte. (Código CB003)');
    }

    const matchedClient = cleanInputDoc
        ? rows.find(r => stripMask(r.cnpj) === cleanInputDoc)
        : null;

    if (!matchedClient) {
        throw new Error('CPF/CNPJ incorreto. Preencha como está no menu "Configurações -> Dados da Empresa" do DKSoft. \n\nSe tiver dúvidas, entre em contato com o suporte.');
    }

    return {
        id_cliente: matchedClient.id_cliente,
        nome_fantasia: matchedClient.nome ? matchedClient.nome.toString().trim() : '',
        id_atendimento: matchedClient.id_cliente,
        cnpj: matchedClient.cnpj ? matchedClient.cnpj.toString().trim() : cleanInputDoc,
        situacao,
        dkonline,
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

        const franchiseCtx = await schoolModel.findFranchiseContextForSchool(schoolDetails.id_cliente);
        const shouldInheritFranchise = Boolean(franchiseCtx && (!existingConfig || !existingConfig.franquia_id));
        const tpl = (shouldInheritFranchise && franchiseCtx.templateConfig) ? franchiseCtx.templateConfig : null;
        const matchedUnit = (shouldInheritFranchise && franchiseCtx.matchedUnit) ? franchiseCtx.matchedUnit : null;

        const configData = existingConfig ? {
            ...existingConfig,
            id_atendimento: schoolDetails.id_cliente,
            hash: hash,
            cnpj: existingConfig.cnpj || schoolDetails.cnpj || cleanInputDoc,
            nome_fantasia: schoolDetails.nome_fantasia,
            ...(tpl ? {
                validador_certificado_link: tpl.validador_certificado_link || existingConfig.validador_certificado_link || schoolModel.DEFAULT_VALIDADOR_CERTIFICADO_LINK,
                theme: tpl.theme || existingConfig.theme || 'indigo',
                emoji: tpl.emoji || existingConfig.emoji || '🤖',
                show_financeiro: tpl.show_financeiro !== 0 && tpl.show_financeiro !== false,
                show_horarios: tpl.show_horarios !== 0 && tpl.show_horarios !== false,
                show_boletim: tpl.show_boletim !== 0 && tpl.show_boletim !== false,
                show_plataforma: tpl.show_plataforma !== 0 && tpl.show_plataforma !== false,
                show_conteudo: tpl.show_conteudo !== 0 && tpl.show_conteudo !== false,
                show_validador: tpl.show_validador !== 0 && tpl.show_validador !== false,
                show_interessados: tpl.show_interessados !== 0 && tpl.show_interessados !== false,
                show_todas_parcelas: tpl.show_todas_parcelas !== 0 && tpl.show_todas_parcelas !== false,
                widget_position: tpl.widget_position || existingConfig.widget_position || 'right',
                widget_text: tpl.widget_text || existingConfig.widget_text || 'Posso ajudar?'
            } : {}),
            ...(matchedUnit ? {
                api_token: existingConfig.api_token || matchedUnit.api_token || '',
                cadastro_interessados_link: existingConfig.cadastro_interessados_link || matchedUnit.cadastro_interessados_link || '',
                atendimento_numero: existingConfig.atendimento_numero || matchedUnit.atendimento_numero || ''
            } : {})
        } : {
            id_atendimento: schoolDetails.id_cliente,
            hash: hash,
            cnpj: schoolDetails.cnpj || cleanInputDoc,
            nome_fantasia: schoolDetails.nome_fantasia,
            portal_aluno_link: schoolModel.buildDefaultPortalAlunoLink(schoolDetails.id_cliente),
            validador_certificado_link: (tpl && tpl.validador_certificado_link && tpl.validador_certificado_link.trim()) ? tpl.validador_certificado_link.trim() : schoolModel.DEFAULT_VALIDADOR_CERTIFICADO_LINK,
            theme: tpl ? (tpl.theme || 'indigo') : 'indigo',
            emoji: tpl ? (tpl.emoji || '🤖') : '🤖',
            show_financeiro: tpl ? (tpl.show_financeiro !== 0 && tpl.show_financeiro !== false) : true,
            show_horarios: tpl ? (tpl.show_horarios !== 0 && tpl.show_horarios !== false) : true,
            show_boletim: tpl ? (tpl.show_boletim !== 0 && tpl.show_boletim !== false) : true,
            show_plataforma: tpl ? (tpl.show_plataforma !== 0 && tpl.show_plataforma !== false) : true,
            show_conteudo: tpl ? (tpl.show_conteudo !== 0 && tpl.show_conteudo !== false) : true,
            show_validador: tpl ? (tpl.show_validador !== 0 && tpl.show_validador !== false) : true,
            show_interessados: tpl ? (tpl.show_interessados !== 0 && tpl.show_interessados !== false) : true,
            show_todas_parcelas: tpl ? (tpl.show_todas_parcelas !== 0 && tpl.show_todas_parcelas !== false) : true,
            widget_position: tpl ? (tpl.widget_position || 'right') : 'right',
            widget_text: tpl ? (tpl.widget_text || 'Posso ajudar?') : 'Posso ajudar?',
            api_token: matchedUnit ? (matchedUnit.api_token || '') : undefined,
            cadastro_interessados_link: matchedUnit ? (matchedUnit.cadastro_interessados_link || '') : '',
            atendimento_numero: matchedUnit ? (matchedUnit.atendimento_numero || '') : ''
        };

        await schoolModel.saveSchoolConfig(configData);

        if (shouldInheritFranchise && franchiseCtx.franquia_id) {
            await schoolModel.assignFranchiseIfUnset(schoolDetails.id_cliente, franchiseCtx.franquia_id);
            await schoolModel.invalidateFranchiseCaches(franchiseCtx.franquia_id, [schoolDetails.id_cliente, hash]);
        }

        await schoolModel.getSchoolConfig(hash);
        whatsappService.ensureDisconnectedStatus(hash);

        const sessionToken = adminAuthService.createSessionToken({
            id_atendimento: schoolDetails.id_atendimento,
            hash
        });
        adminAuthService.setAdminSessionCookie(res, sessionToken, req);

        return res.json({
            success: true,
            id_atendimento: schoolDetails.id_atendimento,
            nome_fantasia: schoolDetails.nome_fantasia,
            hash: hash
        });
    } catch (err) {
        console.error('Erro na validação da escola:', err);

        const customMessages = [
            'ID da escola não localizado.',
            'CPF/CNPJ incorreto. Preencha como está no menu "Configurações -> Dados da Empresa" do DKSoft. \n\nSe tiver dúvidas, entre em contato com o suporte.',
            'Não foi possível entrar. Entre em contato com o suporte. (Código CB001)',
            'Não foi possível entrar. Entre em contato com o suporte. (Código CB002)',
            'Não foi possível entrar. Entre em contato com o suporte. (Código CB003)'
        ];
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

function getSessionStatus(req, res) {
    const token = adminAuthService.extractSessionToken(req);
    const session = adminAuthService.verifySessionToken(token);
    if (!session) {
        return res.json({ authenticated: false });
    }
    return res.json({
        authenticated: true,
        id_atendimento: session.sid
    });
}

function logoutSchool(req, res) {
    adminAuthService.clearAdminSessionCookie(res, req);
    return res.json({ success: true });
}

module.exports = {
    validateSchool,
    getSessionStatus,
    logoutSchool,
    validateSchoolCentral,
    stripMask
};
