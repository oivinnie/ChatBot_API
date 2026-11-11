/**
 * DKSOFT Chatbot
 * Autor: Vinicius P Barbosa
 * Copyright © 2026.
 * É proibida a reprodução ou distribuição sem autorização.
 */

process.on('unhandledRejection', (reason, promise) => {
    const msg = reason && (reason.message || String(reason));
    if (msg && (msg.includes('detached Frame') || msg.includes('Execution context was destroyed') || msg.includes('Target closed') || msg.includes('Session closed'))) {
        return;
    }
    console.error('Rejeição não capturada em:', promise, 'razão:', reason);
});
process.on('uncaughtException', (err) => {
    console.error('Exceção não capturada lançada:', err);
});

require('dotenv').config();
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mysql = require('mysql2/promise');
const { exec } = require('child_process');
const ConfigService = require('./ConfigService');
const DKSoftApiService = require('./DKSoftApiService');

function getOfflineMessage(emoji = '🤖') {
    const cleanEmoji = (emoji || '🤖').toString().trim() || '🤖';
    return `${cleanEmoji} Ops, estou sem conexão. Tente novamente mais tarde. Para casos urgentes, entre em contato direto com a escola.`;
}

async function isChatbotConfigured(schoolOrHash) {
    if (!schoolOrHash) return false;
    const school = typeof schoolOrHash === 'string'
        ? await ConfigService.getSchoolConfig(schoolOrHash)
        : schoolOrHash;
    if (!school) return false;

    const hashKey = school.hash || school.id_atendimento;
    const schools = hashKey ? await ConfigService.getFranchiseSchools(hashKey) : [];
    const hasConfiguredUnit = Array.isArray(schools) && schools.some(s => s && s.api_token && String(s.api_token).trim() !== '');
    const hasOwnToken = !!(school.api_token && String(school.api_token).trim() !== '');
    return hasConfiguredUnit || hasOwnToken;
}

// Helper to calculate payment status: overdue (hoje > vencimento) and blocked (hoje > vencimento + 2 dias)
function getSchoolPaymentStatus(school) {
    if (!school) {
        return { overdue: false, blocked: false, blockedMessage: null };
    }

    // Se a franquia estiver bloqueada por alguma unidade atrasada
    if (school.franchise_blocked) {
        return {
            overdue: true,
            blocked: true,
            blockedMessage: getOfflineMessage(school.emoji || '🤖')
        };
    }

    if (!school.vencimento) {
        return { overdue: false, blocked: false, blockedMessage: null };
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let venc = new Date(school.vencimento);
    if (school.dia_vencimento_franquia) {
        venc.setDate(school.dia_vencimento_franquia);
    }
    venc.setHours(0, 0, 0, 0);

    // Overdue se passou do dia do vencimento
    const overdue = today.getTime() > venc.getTime();

    // Bloqueado se passou de 2 dias do vencimento
    const blockLimit = new Date(venc);
    blockLimit.setDate(blockLimit.getDate() + 2);
    const blocked = today.getTime() > blockLimit.getTime();

    const blockedMessage = blocked
        ? getOfflineMessage(school.emoji || '🤖')
        : null;

    return { overdue, blocked, blockedMessage };
}
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Middleware para habilitar CORS (Cross-Origin Resource Sharing)
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

// Serve arquivos estáticos da pasta public
app.use(express.static(path.join(__dirname, 'public')));

app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// Gerenciamento de sessões em memória
const sessions = {};

// Função para validar a escola na base central MySQL
async function validateSchoolCentral(id_atendimento, cnpj) {
    const dkPool = ConfigService.getDksoftPool();

    try {
        const cleanCnpj = cnpj.replace(/\D/g, '');
        // Busca na tabela tclientes com a coluna dkapp e situacao
        const [rows] = await dkPool.execute(
            'SELECT id_cliente, nome, cnpj, dkapp, situacao FROM TCLIENTES WHERE id_cliente = ?',
            [id_atendimento]
        );

        if (rows.length === 0) {
            throw new Error('ID da escola não localizado.');
        }

        const matchedClient = rows.find(r => {
            const dbCnpjClean = (r.cnpj || '').replace(/\D/g, '');
            return dbCnpjClean === cleanCnpj || r.cnpj === cnpj;
        });

        if (!matchedClient) {
            throw new Error('CNPJ incorreto. Preencha como está no menu "Configurações -> Dados da Empresa" do DKSoft. \n\nSe tiver dúvidas, entre em contato com o suporte.');
        }

        // Verifica se dkapp está ativo (espera-se 'S' ou 's')
        if (!matchedClient.dkapp || matchedClient.dkapp.trim().toUpperCase() !== 'S') {
            throw new Error('DKAPP_INACTIVE');
        }

        // Verifica se a situação está ativa (espera-se 'A')
        if (!matchedClient.situacao || matchedClient.situacao.trim().toUpperCase() !== 'A') {
            throw new Error('DKAPP_INACTIVE');
        }

        return {
            id_cliente: matchedClient.id_cliente,
            nome_fantasia: matchedClient.nome ? matchedClient.nome.toString().trim() : '',
            id_atendimento: matchedClient.id_cliente
        };
    } catch (err) {
        throw err;
    }
}

// Helpers de formatação
function formatUrl(url) {
    if (!url) return '';
    const trimmed = url.trim();
    if (/^https?:\/\//i.test(trimmed)) {
        return trimmed;
    }
    return `https://${trimmed}`;
}

function formatDate(dateStr) {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return dateStr;
    // Evita problemas de fuso horário pegando os componentes locais ou UTC corretos
    const day = String(date.getUTCDate()).padStart(2, '0');
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const year = date.getUTCFullYear();
    return `${day}/${month}/${year}`;
}

function formatCurrency(val) {
    const num = parseFloat(val);
    if (isNaN(num)) return 'R$ 0,00';
    return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// Opções globais simplificadas
async function getGlobalOptions() {
    return { hasOnlineContent: false, hasActiveIntegration: false };
}

const globalOptionsCache = {}; // schoolHash -> { data: options, timestamp: number }
const OPTIONS_CACHE_TTL = 10 * 60 * 1000; // 10 minutos

// Retorna a lista de opções de menu disponíveis com base na configuração da escola
async function getAvailableOptions(hash, studentId = null) {
    if (!studentId) {
        const now = Date.now();
        const cached = globalOptionsCache[hash];
        if (cached && (now - cached.timestamp < OPTIONS_CACHE_TTL)) {
            return cached.data;
        }
    }
    const config = (await ConfigService.getSchoolConfig(hash)) || {};
    const showFinanceiro = config.show_financeiro !== false;
    const showBoletim = config.show_boletim !== false;
    const showValidador = config.show_validador !== false;
    const showInteressados = config.show_interessados !== false;

    const options = [];

    // 1. Financeiro (Boletos e parcelas em aberto via API DKSOFT)
    if (showFinanceiro) {
        options.push({ id: 'financeiro', label: 'Financeiro' });
    }
    // 2. Boletim (Notas e cursos via API DKSOFT)
    if (showBoletim) {
        options.push({ id: 'boletim', label: 'Boletim' });
    }

    // 3. Validador de Certificado (Sempre visível se showValidador estiver ativo)
    if (showValidador) {
        options.push({ 
            id: 'validador', 
            label: 'Validador de Certificado', 
            url: null 
        });
    }

    // 4. Cadastro de Interessados (Apenas se não identificado e showInteressados ativo)
    if (!studentId && showInteressados) {
        options.push({ 
            id: 'cadastro', 
            label: 'Ainda não sou aluno', 
            url: null 
        });
    }

    // 5. Falar com atendente (Apenas se configurado o número de atendimento na escola ou em alguma unidade)
    const franchiseSchools = await ConfigService.getFranchiseSchools(hash);
    const hasUnitPhone = franchiseSchools.some(s => s.atendimento_numero && s.atendimento_numero.toString().trim() !== '');
    if ((config.atendimento_numero && config.atendimento_numero.toString().trim() !== '') || hasUnitPhone) {
        options.push({ 
            id: 'atendente', 
            label: 'Falar com atendente', 
            url: null 
        });
    }

    if (!studentId) {
        globalOptionsCache[hash] = { data: options, timestamp: Date.now() };
    }
    return options;
}

function normalizeCourseKey(name) {
    return (name || '')
        .toString()
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ');
}

async function fetchFranchiseCoursesForCadastro(schools) {
    const courseMap = new Map();
    let failedCount = 0;

    await Promise.all((schools || []).map(async (school) => {
        const apiToken = (school && (school.api_token || process.env.DKSOFT_API_TOKEN) || '').toString().trim();
        if (!apiToken) {
            failedCount++;
            return;
        }
        try {
            const pacotes = await DKSoftApiService.getPacotes(apiToken, { timeout: 8000 });
            for (const p of (pacotes || [])) {
                const rawName = (p && (p.nome || p.PACOTE_NOME || p.name) || '').toString().trim();
                const key = normalizeCourseKey(rawName);
                if (!key) continue;

                if (!courseMap.has(key)) {
                    courseMap.set(key, {
                        key,
                        name: rawName,
                        schools: []
                    });
                }
                const entry = courseMap.get(key);
                const sKey = school.schoolKey || school.hash || String(school.id || school.id_atendimento_vinculado || school.nome_fantasia);
                if (!entry.schools.some(ex => (ex.schoolKey || ex.hash || String(ex.id || ex.id_atendimento_vinculado || ex.nome_fantasia)) === sKey)) {
                    entry.schools.push(school);
                }
            }
        } catch (err) {
            failedCount++;
            console.warn(`[Interessados] Não foi possível consultar pacotes da escola [${school.nome_fantasia}]:`, err.message);
        }
    }));

    return {
        courses: Array.from(courseMap.values()),
        incompleteCourses: failedCount > 0
    };
}

function buildCadastroCoursePrompt(courses, hasFallbackAllOption, prefix = null) {
    let responseText = prefix || 'Qual curso você tem interesse em conhecer?\n\n';
    courses.forEach((c, idx) => {
        responseText += `${idx + 1} - **${c.name}**\n`;
    });

    const options = courses.map((c, idx) => ({
        id: `cadastro_course_${idx + 1}`,
        label: c.name,
        url: null
    }));

    if (hasFallbackAllOption) {
        const otherIndex = courses.length + 1;
        responseText += `${otherIndex} - **Outro curso (ver todas as unidades)**\n`;
        options.push({
            id: 'cadastro_course_all',
            label: 'Outro curso (ver todas as unidades)',
            url: null
        });
    }

    const exitIndex = options.length + 1;
    options.push({ id: 'sair', label: 'Sair', url: null });
    responseText += `\n${exitIndex} - **Sair**`;
    responseText += '\n\nDigite a opção desejada👇';

    return { responseText, options };
}

function buildCadastroSchoolPrompt(schools, prefix = null) {
    let responseText = prefix || 'Selecione a escola que deseja conhecer os cursos:\n\n';
    schools.forEach((s, idx) => {
        responseText += `${idx + 1} - **${s.nome_fantasia}**\n`;
    });

    const options = schools.map((s) => ({
        id: `cadastro_school_${s.schoolKey || s.hash}`,
        label: s.nome_fantasia,
        url: null
    }));
    options.push({ id: 'sair', label: 'Sair', url: null });
    responseText += `\n${schools.length + 1} - **Sair**`;
    responseText += '\n\nDigite a opção desejada👇';

    return { responseText, options };
}

async function sendCadastroResult(res, session, selectedSchool, selectedCourseName = null) {
    const schoolHash = (selectedSchool && selectedSchool.hash) || session.hash;
    const schoolConfig = await ConfigService.getSchoolConfig(schoolHash);

    session.step = 'WELCOME';
    session.student = null;
    delete session.franchiseSchools;
    delete session.cadastroCourses;
    delete session.selectedCadastroCourse;
    delete session.allCadastroSchools;
    delete session.cadastroIncompleteCourses;
    delete session.availableOptions;

    const greeting = await getGreetingMessage(session.hash);
    const rawCadastroLink = ((selectedSchool && selectedSchool.cadastro_interessados_link) || (schoolConfig && schoolConfig.cadastro_interessados_link) || '').toString().trim();
    const redirectUrl = rawCadastroLink !== '' ? formatUrl(rawCadastroLink) : null;
    const unitName = (selectedSchool && selectedSchool.nome_fantasia) || (schoolConfig && schoolConfig.nome_fantasia) || 'nossa unidade';
    const coursePart = selectedCourseName ? ` para o curso **${selectedCourseName}**` : '';

    if (redirectUrl) {
        return res.json({
            response: `Clique no link a seguir para se cadastrar${coursePart} na unidade **${unitName}**:\n[Quero conhecer os cursos](${redirectUrl})\n\nEm breve um atendente retornará o contato 😉`,
            options: greeting.options,
            isIdentified: false,
            redirectUrl: null
        });
    }

    const atendNumber = ((selectedSchool && selectedSchool.atendimento_numero) || (schoolConfig && schoolConfig.atendimento_numero) || '').toString().trim();
    if (atendNumber) {
        const number = atendNumber.replace(/\D/g, '');
        return res.json({
            response: `Para conhecer${coursePart || ' os cursos'} na unidade **${unitName}**, entre em contato via WhatsApp:\n[Abrir WhatsApp](https://wa.me/${number})`,
            options: greeting.options,
            isIdentified: false,
            redirectUrl: null
        });
    }

    return res.json({
        response: `Por favor, entre em contato direto com a unidade **${unitName}** para mais informações sobre${selectedCourseName ? ` o curso **${selectedCourseName}**` : ' os cursos'}.`,
        options: greeting.options,
        isIdentified: false,
        redirectUrl: null
    });
}

// Retorna o ano de nascimento a partir de uma data
function getBirthYear(dateVal) {
    if (!dateVal) return '';
    const date = new Date(dateVal);
    if (isNaN(date.getTime())) return '';
    return String(date.getUTCFullYear());
}

// Retorna a saudação inicial do chatbot
async function getGreetingMessage(hash, studentId = null, studentName = null) {
    const config = (await ConfigService.getSchoolConfig(hash)) || {};
    const emoji = config.emoji || '🤖';
    const options = await getAvailableOptions(hash, studentId);
    
    let response = '';
    if (studentId && studentName) {
        response = `Olá **${studentName}**! Fico feliz em falar com você novamente. ${emoji}\n\nComo posso te ajudar hoje?\n\n`;
    } else {
        const isFranchise = !!(config.is_franchise && config.nome_franquia);
        const nomeExibicao = isFranchise
            ? config.nome_franquia
            : (config.nome_exibicao || config.nome_fantasia || 'DKSOFT');
        if (isFranchise) {
            response = `${emoji} Olá! Seja bem-vindo à **${nomeExibicao}**\n\nComo posso te ajudar hoje?\n\n`;
        } else {
            response = `${emoji} Olá! Seja bem-vindo à Instituição **${nomeExibicao}**\n\nComo posso te ajudar hoje?\n\n`;
        }
    }

    options.forEach((opt, idx) => {
        response += `${idx + 1} - **${opt.label}**\n`;
    });

    if (studentId && studentName) {
        response += `\nDigite a opção desejada ou **Sair** para trocar de aluno.`;
    } else {
        response += `\nDigite a opção desejada👇`;
    }

    const extraButtons = [];
    if (!studentId) {
        if (config.show_validador !== false && config.validador_certificado_link) {
            extraButtons.push({ id: 'validador', label: 'Validador de Certificado', url: null });
        }
        if (config.show_interessados !== false && config.cadastro_interessados_link) {
            extraButtons.push({ id: 'cadastro', label: 'Ainda não sou aluno', url: null });
        }
    }

    return { responseText: response, options, extraButtons };
}

// Retorna a mensagem de bloqueio formatada com a opção de falar com atendente e a opção Sair
async function getBlockedResponse(hash, targetSchool = null) {
    const config = (await ConfigService.getSchoolConfig(hash)) || {};
    const rawNumber = (targetSchool && targetSchool.atendimento_numero) || config.atendimento_numero || '';
    const atendimentoNumber = rawNumber ? rawNumber.toString().trim() : '';
    const atendenteOptions = [];
    let responseText = "Entre em contato com a escola para mais informações";
    
    let optIndex = 1;
    if (atendimentoNumber) {
        atendenteOptions.push({
            id: 'atendente',
            label: 'Falar com atendente',
            url: null
        });
        responseText += `\n\n${optIndex} - **Falar com atendente**`;
        optIndex++;
    }
    
    // Adiciona o botão Sair
    atendenteOptions.push({
        id: 'sair',
        label: 'Sair',
        url: null
    });
    responseText += `\n${optIndex} - **Sair**`;
    
    responseText += "\n\nDigite a opção desejada👇";
    
    return {
        response: responseText,
        options: atendenteOptions,
        isIdentified: false
    };
}

// Lógica de consulta de Boleto via API DKSOFT
async function processBoleto(hash, session, studentId, studentName) {
    try {
        const config = (await ConfigService.getSchoolConfig(hash)) || {};
        const apiToken = (session && session.targetSchool && session.targetSchool.api_token) || config.api_token || config.api_keys || process.env.DKSOFT_API_TOKEN;

        if (!apiToken) {
            return `Esta escola ainda não possui o Token da API DKSOFT configurado no painel administrativo. Por favor, entre em contato com a secretaria.`;
        }

        const parcelas = await DKSoftApiService.getParcelasAbertas(apiToken, studentId);

        if (!parcelas || parcelas.length === 0) {
            return `Não encontrei nenhum boleto pendente cadastrado para **${studentName}**. 🎉\n\nSe precisar de algo mais, escolha outra opção ou digite **Sair**.`;
        }

        // Filtra parcelas de cursos cancelados se houver indicação
        const parcelasValidas = parcelas.filter(p => {
            const sit = (p.situacao_curso || '').toString().trim().toLowerCase();
            return sit !== 'cancelado' && sit !== 'acordo cancelamento';
        });

        if (parcelasValidas.length === 0) {
            return `Não encontrei nenhum boleto pendente em aberto para **${studentName}**. 🎉\n\nSe precisar de algo mais, escolha outra opção ou digite **Sair**.`;
        }

        const showTodasParcelas = config.show_todas_parcelas !== false;
        const messageParts = [];

        const headerText = showTodasParcelas 
            ? `Aqui estão as parcelas pendentes para **${studentName}**:`
            : `Aqui está a sua próxima parcela em aberto para **${studentName}**:`;
        
        messageParts.push(headerText);

        const orderedParcelas = showTodasParcelas
            ? parcelasValidas
            : [...parcelasValidas].sort((a, b) => {
                const ta = a && a.vencimento ? new Date(a.vencimento).getTime() : Number.MAX_SAFE_INTEGER;
                const tb = b && b.vencimento ? new Date(b.vencimento).getTime() : Number.MAX_SAFE_INTEGER;
                return (isNaN(ta) ? Number.MAX_SAFE_INTEGER : ta) - (isNaN(tb) ? Number.MAX_SAFE_INTEGER : tb);
            });
        const itemsToShow = showTodasParcelas ? orderedParcelas : orderedParcelas.slice(0, 1);

        itemsToShow.forEach((row, index) => {
            const contrato = row.contrato ? `Contrato: ${row.contrato} - ` : '';
            const pacote = row.pacote || 'Curso';
            let itemText = `📄 **${contrato}${pacote}**\n`;
            const vencimento = formatDate(row.vencimento);
            const valor = formatCurrency(row.valor);
            const historico = row.historico ? row.historico.toString().trim() : 'Mensalidade';
            const link = row.pj_link ? row.pj_link.toString().trim() : '';

            itemText += `${index + 1} - **${historico}**\n`;
            itemText += `   📅 Vencimento: ${vencimento}\n`;
            itemText += `   💰 Valor: ${valor}\n`;

            if (link) {
                itemText += `   🔗 [Clique aqui para abrir o boleto / pagar via PIX](${link})\n`;
            } else {
                itemText += `   📞 Entre em contato com a secretaria da escola para mais informações\n`;
            }

            messageParts.push(itemText.trim());
        });

        messageParts.push(`Se precisar de algo mais, escolha outra opção ou digite **Sair**.`);
        return messageParts;
    } catch (err) {
        console.error('Erro ao buscar parcelas via API:', err);
        return `Desculpe, ocorreu um erro ao consultar seus boletos via API. Por favor, tente novamente mais tarde.`;
    }
}

// Obtem a situacao atual do aluno via API DKSOFT
async function getStudentStatus(hash, studentId, targetSchool = null) {
    try {
        const config = await ConfigService.getSchoolConfig(hash);
        const apiToken = (targetSchool && targetSchool.api_token) || (config && (config.api_token || config.api_keys)) || process.env.DKSOFT_API_TOKEN;
        if (apiToken) {
            const aluno = await DKSoftApiService.getAlunoPorId(apiToken, studentId);
            if (aluno && aluno.situacao) {
                return aluno.situacao.trim();
            }
        }
    } catch (err) {
        console.error('Erro ao verificar status do aluno via API:', err.message);
    }
    return '';
}

// Exibe as notas do curso selecionado via API DKSOFT
async function showBoletimForCourse(targetHash, session, selectedCourse) {
    try {
        const config = (await ConfigService.getSchoolConfig(targetHash)) || {};
        const apiToken = (session && session.targetSchool && session.targetSchool.api_token) || config.api_token || config.api_keys || process.env.DKSOFT_API_TOKEN;

        const todasProvas = await DKSoftApiService.getProvasAluno(apiToken, session.student.id);

        const matriculaStr = selectedCourse.dataMatricula ? ` | Matrícula: ${formatDate(selectedCourse.dataMatricula)}` : '';
        let responseText = `📖 **Curso:** ${selectedCourse.nome}\n`;
        responseText += `📄 Contrato: ${selectedCourse.contrato}${matriculaStr}\n\n`;

        // Filtra provas vinculadas a este curso (id_aluno_curso)
        const provasCurso = (todasProvas || []).filter(p => String(p.id_aluno_curso) === String(selectedCourse.id));

        if (provasCurso.length === 0) {
            responseText += `Nenhuma nota de avaliação registrada para este curso. 📖`;
        } else {
            responseText += `📝 **Notas das Avaliações:**\n`;
            provasCurso.forEach(p => {
                const provaNome = p.prova_nome || p.prova || 'Avaliação';
                const notaStr = (p.nota !== null && p.nota !== undefined) ? String(p.nota) : 'Sem Nota';
                const dataStr = p.data ? ` (${formatDate(p.data)})` : '';
                const moduloStr = p.modulo ? ` [${p.modulo}]` : '';
                responseText += `• **${provaNome}${moduloStr}**: ${notaStr}${dataStr}\n`;
            });
        }

        session.step = 'WELCOME';
        const greetingHash = (session && session.hash) || targetHash;
        const greeting = await getGreetingMessage(greetingHash, session.student.id, session.student.nome);

        responseText += `\n\nSe precisar de algo mais, escolha outra opção ou digite **Sair**.`;

        return {
            response: responseText,
            options: greeting.options,
            isIdentified: true
        };
    } catch (err) {
        console.error('Erro ao buscar notas do boletim via API:', err);
        session.step = 'WELCOME';
        const greetingHash = (session && session.hash) || targetHash;
        const greeting = await getGreetingMessage(greetingHash, session.student.id, session.student.nome);
        return {
            response: 'Erro ao consultar boletim via API. Por favor, tente novamente.',
            options: greeting.options,
            isIdentified: true
        };
    }
}

// Lógica de seleção de curso para visualização de boletim via API DKSOFT
async function handleBoletimCourseSelection(hash, session) {
    try {
        const config = (await ConfigService.getSchoolConfig(hash)) || {};
        const apiToken = (session && session.targetSchool && session.targetSchool.api_token) || config.api_token || config.api_keys || process.env.DKSOFT_API_TOKEN;
        const greetingHash = (session && session.hash) || hash;

        if (!apiToken) {
            session.step = 'WELCOME';
            const greeting = await getGreetingMessage(greetingHash, session.student.id, session.student.nome);
            return {
                response: 'Esta escola ainda não possui o Token da API DKSOFT configurado no painel administrativo.',
                options: greeting.options,
                isIdentified: true
            };
        }

        const cursos = await DKSoftApiService.getCursosAluno(apiToken, session.student.id);
        const cursosAtivos = (cursos || []).filter(c => {
            const sit = (c.situacao || '').toString().trim().toLowerCase();
            return sit !== 'cancelado' && sit !== 'acordo cancelamento';
        });

        if (cursosAtivos.length === 0) {
            session.step = 'WELCOME';
            const greeting = await getGreetingMessage(greetingHash, session.student.id, session.student.nome);
            return {
                response: `Não encontrei nenhum curso ativo ou concluído cadastrado para **${session.student.nome}**.`,
                options: greeting.options,
                isIdentified: true
            };
        }

        session.courses = cursosAtivos.map(c => ({
            id: c.id_aluno_curso,
            nome: (c.pacote || 'Curso').toString().trim(),
            contrato: (c.contrato || 'Sem Contrato').toString().trim(),
            situacao: (c.situacao || 'Ativo').toString().trim(),
            dataMatricula: c.data_matricula
        }));

        // Se houver apenas 1 curso ativo, exibe diretamente o boletim desse curso!
        if (session.courses.length === 1) {
            return await showBoletimForCourse(hash, session, session.courses[0]);
        }

        session.step = 'AWAITING_COURSE_SELECTION';

        let courseListText = `Para consultar seu Boletim, por favor selecione o curso correspondente:\n\n`;
        session.courses.forEach((c, idx) => {
            courseListText += `${idx + 1} - **${c.contrato} - ${c.nome}** (Situação: ${c.situacao})\n`;
        });
        courseListText += `\nDigite apenas o número correspondente.`;

        const courseOptions = session.courses.map((c, idx) => ({
            id: `course_${c.id}`,
            label: `${c.contrato} - ${c.nome}`
        }));

        return {
            response: courseListText,
            options: courseOptions,
            isIdentified: true
        };
    } catch (err) {
        console.error('Erro ao buscar cursos do aluno para boletim via API:', err);
        session.step = 'WELCOME';
        const greetingHash = (session && session.hash) || hash;
        const greeting = await getGreetingMessage(greetingHash, session.student.id, session.student.nome);
        return {
            response: 'Ocorreu um erro ao buscar seus cursos via API. Por favor, tente novamente.',
            options: greeting.options,
            isIdentified: true
        };
    }
}

async function chatHandler(req, res) {
    const { sessionId, message, hash } = req.body;
    if (!sessionId || typeof message !== 'string') {
        return res.status(400).json({ error: 'Parâmetros inválidos.' });
    }

    // Se a sessão estiver processando uma mensagem anterior, aguarda brevemente a conclusão em vez de descartar
    if (sessions[sessionId] && sessions[sessionId].isProcessing) {
        let retries = 0;
        while (sessions[sessionId] && sessions[sessionId].isProcessing && retries < 6) {
            await delay(500);
            retries++;
        }
        if (sessions[sessionId]) {
            sessions[sessionId].isProcessing = false;
        }
    }

    // Inicializa a sessão se não existir
    if (!sessions[sessionId]) {
        sessions[sessionId] = {
            step: 'WELCOME',
            intent: null,
            students: [],
            student: null,
            hash: hash || null
        };
    }

    const session = sessions[sessionId];
    session.isProcessing = true;
    session.processingStartedAt = Date.now();

    // Sobrescreve res.json para liberar a trava de processamento ao responder e adicionar rodapé de instrução menu
    const NO_FOOTER_STEPS = [
        'WELCOME',
        'AWAITING_IDENTIFICATION',
        'AWAITING_STUDENT_SELECTION',
        'AWAITING_UNIT_SELECTION',
        'ATENDENTE_SCHOOL_SELECTION',
        'CADASTRO_COURSE_SELECTION',
        'CADASTRO_SCHOOL_SELECTION'
    ];
    const originalJson = res.json;
    res.json = function(data) {
        session.isProcessing = false;
        if (data && !data.blocked) {
            const isWhatsApp = req.body && req.body.isWhatsApp;
            const isNoFooterStep = NO_FOOTER_STEPS.includes(session.step);

            if (Array.isArray(data.response)) {
                if (isWhatsApp) {
                    if (!isNoFooterStep && data.response[0] && !/\bmenu\b/i.test(data.response[0])) {
                        data.response[0] = `${data.response[0].trim()}\n\n💡 *Digite "menu" a qualquer momento para voltar ao menu principal.*`;
                    }
                } else {
                    data.response = data.response.join('\n\n');
                }
            }

            if (typeof data.response === 'string' && data.response.trim()) {
                if (!isNoFooterStep && !/\bmenu\b/i.test(data.response)) {
                    data.response = `${data.response.trim()}\n\n💡 *Digite "menu" a qualquer momento para voltar ao menu principal.*`;
                }
            }
        }
        return originalJson.call(this, data);
    };

    try {
        // Verifica se o chatbot possui configuração ativa e não está bloqueado por inadimplência
        if (!hash) {
            return res.json({
                response: getOfflineMessage('🤖'),
                options: [],
                isIdentified: false,
                blocked: true
            });
        }

        try {
            const school = await ConfigService.getSchoolConfig(hash);
            const configured = await isChatbotConfigured(school);
            if (!school || !configured) {
                return res.json({
                    response: getOfflineMessage((school && school.emoji) || '🤖'),
                    options: [],
                    isIdentified: false,
                    blocked: true
                });
            }

            const paymentStatus = getSchoolPaymentStatus(school);
            if (paymentStatus.blocked) {
                return res.json({
                    response: paymentStatus.blockedMessage,
                    options: [],
                    isIdentified: false,
                    blocked: true
                });
            }
        } catch (err) {
            console.error('Erro ao verificar configuração/pagamento no chatHandler:', err.message);
        }
    // Inicializa a sessão se não existir
    if (!sessions[sessionId]) {
        sessions[sessionId] = {
            step: 'WELCOME',
            intent: null,
            students: [],
            student: null,
            hash: hash || null
        };
    }

    const session = sessions[sessionId];
    if (hash && session.hash !== hash) {
        session.hash = hash;
        session.student = null;
        session.students = [];
        session.step = 'WELCOME';
        session.intent = null;
        delete session.targetSchoolHash;
        delete session.targetSchool;
        delete session.matchingStudents;
        delete session.matchingSchools;
        delete session.franchiseSchools;
        delete session.cadastroCourses;
        delete session.selectedCadastroCourse;
        delete session.allCadastroSchools;
        delete session.cadastroIncompleteCourses;
        delete session.atendenteSchools;
    }

    const text = message.trim();
    const cleanText = text.toLowerCase();

    // Comando global: 'menu' (volta ao menu principal mantendo a identificação do aluno)
    if (cleanText === 'menu') {
        session.step = 'WELCOME';
        session.intent = null;
        session.students = [];
        delete session.matchingStudents;
        delete session.matchingSchools;
        delete session.franchiseSchools;
        delete session.cadastroCourses;
        delete session.selectedCadastroCourse;
        delete session.allCadastroSchools;
        delete session.cadastroIncompleteCourses;
        delete session.atendenteSchools;
        
        const studentId = session.student ? session.student.id : null;
        const studentNome = session.student ? session.student.nome : null;
        const greeting = await getGreetingMessage(session.hash, studentId, studentNome);
        
        return res.json({ 
            response: greeting.responseText,
            options: greeting.options,
            isIdentified: !!session.student
        });
    }

    // Comando global: 'sair', 'limpar', 'novo' (desloga o aluno e se despede)
    if (cleanText === 'sair' || cleanText === 'limpar' || cleanText === 'novo') {
        const studentNome = session.student ? session.student.nome : '';
        
        session.step = 'WELCOME';
        session.intent = null;
        session.students = [];
        session.student = null;
        session.justLoggedOut = true;
        delete session.targetSchoolHash;
        delete session.targetSchool;
        delete session.matchingStudents;
        delete session.matchingSchools;
        delete session.franchiseSchools;
        delete session.cadastroCourses;
        delete session.selectedCadastroCourse;
        delete session.allCadastroSchools;
        delete session.cadastroIncompleteCourses;
        delete session.atendenteSchools;
        
        let schoolEmoji = '🤖';
        try {
            const config = await ConfigService.getSchoolConfig(session.hash);
            if (config && config.emoji) {
                schoolEmoji = config.emoji;
            }
        } catch (errEmoji) {
            console.error('Erro ao buscar emoji da escola para despedida:', errEmoji);
        }
        
        const goodbyeText = studentNome 
            ? `👋 Até logo **${studentNome}**, se precisar de algo é só me mandar mensagem! ${schoolEmoji}`
            : `👋 Até logo, se precisar de algo é só me mandar mensagem! ${schoolEmoji}`;
            
        const greeting = await getGreetingMessage(session.hash);
        return res.json({ 
            response: goodbyeText,
            options: greeting.options,
            isIdentified: false
        });
    }

    // Tratamento para quando o aluno está bloqueado e oferecemos apenas a opção de atendente
    if (session.step === 'BLOCKED_REDIRECT') {
        const hasAtendente = session.availableOptions && session.availableOptions.some(opt => opt.id === 'atendente');
        const indexSair = hasAtendente ? '2' : '1';
        const indexAtendente = '1';
        
        if (hasAtendente && (cleanText === indexAtendente || cleanText.includes('atendente') || cleanText.includes('atendimento') || cleanText.includes('falar') || cleanText.includes('suporte'))) {
            const config = (await ConfigService.getSchoolConfig(session.hash)) || {};
            const rawNum = (session.targetSchool && session.targetSchool.atendimento_numero) || config.atendimento_numero || '';
            const number = rawNum ? rawNum.replace(/\D/g, '') : '';
            const responseText = number 
                ? `Clique nesse link para falar com um atendente da escola via whatsapp: [Abrir WhatsApp](https://wa.me/${number})` 
                : `Desculpe, o número de atendimento não está configurado.`;
            
            session.step = 'WELCOME';
            session.student = null;
            delete session.targetSchool;
            const greeting = await getGreetingMessage(session.hash, null, null);
            return res.json({
                response: responseText,
                options: greeting.options,
                isIdentified: false
            });
        }
        
        // Se escolheu Sair (por índice correspondente ou por palavra-chave)
        if (cleanText === indexSair || cleanText === 'sair' || cleanText === 'limpar' || cleanText === 'novo') {
            session.step = 'WELCOME';
            session.student = null;
            session.justLoggedOut = true;
            delete session.targetSchoolHash;
            delete session.targetSchool;
            delete session.matchingStudents;
            delete session.matchingSchools;
            
            let schoolEmoji = '🤖';
            try {
                const config = await ConfigService.getSchoolConfig(session.hash);
                if (config && config.emoji) {
                    schoolEmoji = config.emoji;
                }
            } catch (errEmoji) {}
            
            const goodbyeText = `👋 Até logo, se precisar de algo é só me mandar mensagem! ${schoolEmoji}`;
            const greeting = await getGreetingMessage(session.hash, null, null);
            return res.json({
                response: goodbyeText,
                options: greeting.options,
                isIdentified: false
            });
        }
        
        if (cleanText === 'menu') {
            session.step = 'WELCOME';
            session.student = null;
            delete session.targetSchoolHash;
            delete session.matchingStudents;
            delete session.matchingSchools;
            const greeting = await getGreetingMessage(session.hash, null, null);
            return res.json({
                response: greeting.responseText,
                options: greeting.options,
                isIdentified: false
            });
        }
        
        // Se digitou qualquer outra coisa, apenas resetamos para WELCOME e deixamos seguir o fluxo normal
        session.step = 'WELCOME';
        session.student = null;
    }

    // Tratamento para quando não há link de cadastro e oferecemos apenas falar com atendente e sair
    if (session.step === 'CADASTRO_REDIRECT') {
        const hasAtendente = session.availableOptions && session.availableOptions.some(opt => opt.id === 'atendente');
        const indexSair = hasAtendente ? '2' : '1';
        const indexAtendente = '1';
        
        if (hasAtendente && (cleanText === indexAtendente || cleanText.includes('atendente') || cleanText.includes('atendimento') || cleanText.includes('falar') || cleanText.includes('suporte'))) {
            const config = (await ConfigService.getSchoolConfig(session.hash)) || {};
            const rawNum = (session.targetSchool && session.targetSchool.atendimento_numero) || config.atendimento_numero || '';
            const number = rawNum ? rawNum.replace(/\D/g, '') : '';
            const responseText = number 
                ? `Clique nesse link para falar com um atendente da escola via whatsapp: [Abrir WhatsApp](https://wa.me/${number})` 
                : `Desculpe, o número de atendimento não está configurado.`;
            
            session.step = 'WELCOME';
            session.student = null;
            delete session.targetSchool;
            const greeting = await getGreetingMessage(session.hash, null, null);
            return res.json({
                response: responseText,
                options: greeting.options,
                isIdentified: false
            });
        }
        
        // Se escolheu Sair (por índice correspondente ou por palavra-chave)
        if (cleanText === indexSair || cleanText === 'sair' || cleanText === 'limpar' || cleanText === 'novo') {
            session.step = 'WELCOME';
            session.student = null;
            session.justLoggedOut = true;
            delete session.targetSchoolHash;
            delete session.targetSchool;
            delete session.matchingStudents;
            delete session.matchingSchools;
            
            let schoolEmoji = '🤖';
            try {
                const config = await ConfigService.getSchoolConfig(session.hash);
                if (config && config.emoji) {
                    schoolEmoji = config.emoji;
                }
            } catch (errEmoji) {}
            
            const goodbyeText = `👋 Até logo, se precisar de algo é só me mandar mensagem! ${schoolEmoji}`;
            const greeting = await getGreetingMessage(session.hash, null, null);
            return res.json({
                response: goodbyeText,
                options: greeting.options,
                isIdentified: false
            });
        }

        if (cleanText === 'menu') {
            session.step = 'WELCOME';
            session.student = null;
            delete session.targetSchoolHash;
            delete session.matchingStudents;
            delete session.matchingSchools;
            const greeting = await getGreetingMessage(session.hash, null, null);
            return res.json({
                response: greeting.responseText,
                options: greeting.options,
                isIdentified: false
            });
        }
        
        // Se digitou qualquer outra coisa, apenas resetamos para WELCOME e deixamos seguir o fluxo normal
        session.step = 'WELCOME';
        session.student = null;
    }

    // Tratamento para seleção do curso desejado antes da escolha de escola (cadastro de interessados)
    if (session.step === 'CADASTRO_COURSE_SELECTION') {
        const courses = session.cadastroCourses || [];
        const hasFallbackAllOption = Boolean(session.cadastroIncompleteCourses && session.allCadastroSchools && session.allCadastroSchools.length > 0);
        const totalSelectable = courses.length + (hasFallbackAllOption ? 1 : 0);
        const indexOther = hasFallbackAllOption ? String(courses.length + 1) : null;
        const indexSair = String(totalSelectable + 1);

        const choice = parseInt(text);
        if (hasFallbackAllOption && (String(choice) === indexOther || cleanText.includes('outro') || cleanText.includes('todas'))) {
            const allSchools = session.allCadastroSchools || [];
            session.step = 'CADASTRO_SCHOOL_SELECTION';
            session.franchiseSchools = allSchools;
            delete session.selectedCadastroCourse;
            delete session.cadastroCourses;
            delete session.cadastroIncompleteCourses;

            const schoolPrompt = buildCadastroSchoolPrompt(allSchools);
            session.availableOptions = schoolPrompt.options;
            return res.json({
                response: schoolPrompt.responseText,
                options: schoolPrompt.options,
                isIdentified: false,
                redirectUrl: null
            });
        }

        let selectedCourse = null;
        if (!isNaN(choice) && choice >= 1 && choice <= courses.length) {
            selectedCourse = courses[choice - 1];
        }
        if (!selectedCourse) {
            const normalizedInput = normalizeCourseKey(text);
            if (normalizedInput) {
                selectedCourse = courses.find(c => c.key === normalizedInput) ||
                    courses.find(c => c.key.includes(normalizedInput) || normalizedInput.includes(c.key));
            }
        }

        if (selectedCourse) {
            const matchingSchools = selectedCourse.schools || [];
            if (matchingSchools.length === 1) {
                return await sendCadastroResult(res, session, matchingSchools[0], selectedCourse.name);
            }

            if (matchingSchools.length > 1) {
                session.step = 'CADASTRO_SCHOOL_SELECTION';
                session.franchiseSchools = matchingSchools;
                session.selectedCadastroCourse = selectedCourse.name;
                delete session.cadastroCourses;
                delete session.allCadastroSchools;
                delete session.cadastroIncompleteCourses;

                const schoolPrompt = buildCadastroSchoolPrompt(
                    matchingSchools,
                    `O curso **${selectedCourse.name}** está disponível nas seguintes unidades. Selecione a escola de sua preferência:\n\n`
                );
                session.availableOptions = schoolPrompt.options;
                return res.json({
                    response: schoolPrompt.responseText,
                    options: schoolPrompt.options,
                    isIdentified: false,
                    redirectUrl: null
                });
            }
        }

        if (cleanText === indexSair || cleanText === 'sair' || cleanText === 'limpar' || cleanText === 'novo') {
            session.step = 'WELCOME';
            session.student = null;
            session.justLoggedOut = true;
            delete session.franchiseSchools;
            delete session.cadastroCourses;
            delete session.selectedCadastroCourse;
            delete session.allCadastroSchools;
            delete session.cadastroIncompleteCourses;
            delete session.availableOptions;

            let schoolEmoji = '🤖';
            try {
                const config = await ConfigService.getSchoolConfig(session.hash);
                if (config && config.emoji) schoolEmoji = config.emoji;
            } catch (errEmoji) {}

            const goodbyeText = `👋 Até logo, se precisar de algo é só me mandar mensagem! ${schoolEmoji}`;
            const greeting = await getGreetingMessage(session.hash, null, null);
            return res.json({
                response: goodbyeText,
                options: greeting.options,
                isIdentified: false
            });
        }

        if (cleanText === 'menu') {
            session.step = 'WELCOME';
            session.student = null;
            delete session.franchiseSchools;
            delete session.cadastroCourses;
            delete session.selectedCadastroCourse;
            delete session.allCadastroSchools;
            delete session.cadastroIncompleteCourses;
            delete session.availableOptions;
            const greeting = await getGreetingMessage(session.hash, null, null);
            return res.json({
                response: greeting.responseText,
                options: greeting.options,
                isIdentified: false
            });
        }

        const retryPrompt = buildCadastroCoursePrompt(
            courses,
            hasFallbackAllOption,
            'Opção inválida. Selecione o curso que você tem interesse em conhecer:\n\n'
        );
        session.availableOptions = retryPrompt.options;
        return res.json({
            response: retryPrompt.responseText,
            options: retryPrompt.options,
            isIdentified: false,
            redirectUrl: null
        });
    }

    // Tratamento para seleção de escola da franquia para cadastro de interessados
    if (session.step === 'CADASTRO_SCHOOL_SELECTION') {
        const schools = session.franchiseSchools || [];
        const indexSair = String(schools.length + 1);

        // 1. Mapeamento por índice numérico
        const choice = parseInt(text);
        let selectedSchool = null;
        if (!isNaN(choice) && choice >= 1 && choice <= schools.length) {
            selectedSchool = schools[choice - 1];
        }

        // 2. Mapeamento por palavra-chave textuais ou do label
        if (!selectedSchool) {
            const cleanTextLower = cleanText.trim();
            selectedSchool = schools.find(s => {
                const nameLower = s.nome_fantasia.toLowerCase();
                return cleanTextLower.includes(nameLower) || nameLower.includes(cleanTextLower);
            });
        }

        if (selectedSchool) {
            return await sendCadastroResult(res, session, selectedSchool, session.selectedCadastroCourse || null);
        }

        // Se escolheu Sair
        if (cleanText === indexSair || cleanText === 'sair' || cleanText === 'limpar' || cleanText === 'novo') {
            session.step = 'WELCOME';
            session.student = null;
            session.justLoggedOut = true;
            delete session.franchiseSchools;
            delete session.cadastroCourses;
            delete session.selectedCadastroCourse;
            delete session.allCadastroSchools;
            delete session.cadastroIncompleteCourses;
            delete session.availableOptions;

            let schoolEmoji = '🤖';
            try {
                const config = await ConfigService.getSchoolConfig(session.hash);
                if (config && config.emoji) {
                    schoolEmoji = config.emoji;
                }
            } catch (errEmoji) {}

            const goodbyeText = `👋 Até logo, se precisar de algo é só me mandar mensagem! ${schoolEmoji}`;
            const greeting = await getGreetingMessage(session.hash, null, null);
            return res.json({
                response: goodbyeText,
                options: greeting.options,
                isIdentified: false
            });
        }

        if (cleanText === 'menu') {
            session.step = 'WELCOME';
            session.student = null;
            delete session.franchiseSchools;
            delete session.cadastroCourses;
            delete session.selectedCadastroCourse;
            delete session.allCadastroSchools;
            delete session.cadastroIncompleteCourses;
            delete session.availableOptions;
            const greeting = await getGreetingMessage(session.hash, null, null);
            return res.json({
                response: greeting.responseText,
                options: greeting.options,
                isIdentified: false
            });
        }

        // Se digitou qualquer outra coisa inválida, repete a pergunta
        const retryPrompt = buildCadastroSchoolPrompt(
            schools,
            'Opção inválida. Selecione a escola que deseja conhecer os cursos:\n\n'
        );
        session.availableOptions = retryPrompt.options;

        return res.json({
            response: retryPrompt.responseText,
            options: retryPrompt.options,
            isIdentified: false,
            redirectUrl: null
        });
    }

    // Tratamento para seleção de escola da franquia ao falar com atendente via WhatsApp
    if (session.step === 'ATENDENTE_SCHOOL_SELECTION') {
        const schools = session.atendenteSchools || [];
        const indexSair = String(schools.length + 1);

        const choice = parseInt(text);
        let selectedSchool = null;
        if (!isNaN(choice) && choice >= 1 && choice <= schools.length) {
            selectedSchool = schools[choice - 1];
        }

        if (!selectedSchool) {
            const cleanTextLower = cleanText.trim();
            selectedSchool = schools.find(s => {
                const nameLower = s.nome_fantasia.toLowerCase();
                return cleanTextLower.includes(nameLower) || nameLower.includes(cleanTextLower);
            });
        }

        if (selectedSchool) {
            session.step = 'WELCOME';
            delete session.atendenteSchools;
            delete session.availableOptions;

            const greeting = await getGreetingMessage(session.hash, session.student ? session.student.id : null, session.student ? session.student.nome : null);
            const number = selectedSchool.atendimento_numero ? selectedSchool.atendimento_numero.replace(/\D/g, '') : '';
            const responseText = number
                ? `Clique nesse link para falar com um atendente da unidade **${selectedSchool.nome_fantasia}** via whatsapp:\n[Abrir WhatsApp](https://wa.me/${number})`
                : `Desculpe, o número de atendimento desta unidade não está configurado.`;

            return res.json({
                response: responseText,
                options: greeting.options,
                isIdentified: !!session.student
            });
        }

        if (cleanText === indexSair || cleanText === 'sair' || cleanText === 'limpar' || cleanText === 'novo') {
            session.step = 'WELCOME';
            session.student = null;
            session.justLoggedOut = true;
            delete session.targetSchoolHash;
            delete session.targetSchool;
            delete session.atendenteSchools;
            delete session.availableOptions;

            let schoolEmoji = '🤖';
            try {
                const config = await ConfigService.getSchoolConfig(session.hash);
                if (config && config.emoji) schoolEmoji = config.emoji;
            } catch (errEmoji) {}

            const goodbyeText = `👋 Até logo, se precisar de algo é só me mandar mensagem! ${schoolEmoji}`;
            const greeting = await getGreetingMessage(session.hash, null, null);
            return res.json({
                response: goodbyeText,
                options: greeting.options,
                isIdentified: false
            });
        }

        if (cleanText === 'menu') {
            session.step = 'WELCOME';
            delete session.atendenteSchools;
            delete session.availableOptions;
            const greeting = await getGreetingMessage(session.hash, session.student ? session.student.id : null, session.student ? session.student.nome : null);
            return res.json({
                response: greeting.responseText,
                options: greeting.options,
                isIdentified: !!session.student
            });
        }

        let responseText = "Opção inválida. Selecione a unidade para falar com um atendente:\n\n";
        schools.forEach((s, idx) => {
            responseText += `${idx + 1} - **${s.nome_fantasia}**\n`;
        });
        const schoolOptions = schools.map(s => ({
            id: `atendente_school_${s.schoolKey || s.hash}`,
            label: s.nome_fantasia,
            url: null
        }));
        schoolOptions.push({ id: 'sair', label: 'Sair', url: null });
        responseText += `\n${schools.length + 1} - **Sair**`;
        responseText += "\n\nDigite a opção desejada👇";

        return res.json({
            response: responseText,
            options: schoolOptions,
            isIdentified: !!session.student
        });
    }

    // Real-time status check
    if (session.student) {
        const targetHash = session.targetSchoolHash || session.hash;
        const status = await getStudentStatus(targetHash, session.student.id, session.targetSchool);
        if (status === 'B') {
            const blocked = await getBlockedResponse(targetHash, session.targetSchool);
            session.student = null;
            session.step = 'BLOCKED_REDIRECT';
            session.availableOptions = blocked.options;
            return res.json(blocked);
        } else if (status === 'I') {
            session.student = null;
            session.step = 'WELCOME';
            delete session.targetSchoolHash;
            delete session.targetSchool;
            return res.json({
                response: "Não localizei o cadastro",
                options: [],
                isIdentified: false
            });
        }
    }

    // Fluxo de decisão com base nos estados
    if (session.step === 'WELCOME') {
        const targetHash = session.targetSchoolHash || session.hash;
        const options = await getAvailableOptions(targetHash, session.student ? session.student.id : null);
        session.availableOptions = options;

        let selectedOption = null;

        // 1. Mapeamento por índice numérico
        const choiceIdx = parseInt(cleanText) - 1;
        if (!isNaN(choiceIdx) && choiceIdx >= 0 && choiceIdx < options.length) {
            selectedOption = options[choiceIdx];
        }

        // 2. Mapeamento por palavras-chave textuais
        if (!selectedOption) {
            selectedOption = options.find(opt => {
                if (opt.id === 'financeiro') {
                    return cleanText.includes('financeiro') || cleanText.includes('boleto') || cleanText.includes('parcela') || cleanText.includes('mensalidade') || cleanText.includes('carnê') || cleanText.includes('carne') || cleanText.includes('pix');
                } else if (opt.id === 'boletim') {
                    return cleanText.includes('boletim') || cleanText.includes('nota') || cleanText.includes('notas') || cleanText.includes('prova') || cleanText.includes('grade');
                } else if (opt.id === 'validador') {
                    return cleanText.includes('validador') || cleanText.includes('validação') || cleanText.includes('validacao') || cleanText.includes('certificado') || cleanText.includes('comprovação') || cleanText.includes('comprovacao');
                } else if (opt.id === 'atendente') {
                    return cleanText.includes('atendente') || cleanText.includes('atendimento') || cleanText.includes('falar') || cleanText.includes('suporte') || cleanText.includes('secretaria') || cleanText.includes('secretária');
                } else if (opt.id === 'cadastro') {
                    return cleanText.includes('cadastro') || cleanText.includes('interessado') || cleanText.includes('matrícula') || cleanText.includes('matricula') || cleanText.includes('inscrição') || cleanText.includes('inscricao') || cleanText.includes('atendente') || cleanText.includes('secretaria') || cleanText.includes('secretária') || cleanText.includes('suporte');
                }
                return false;
            });
        }

        if (selectedOption) {
            session.justLoggedOut = false;
            if (selectedOption.id === 'financeiro') {
                session.intent = 'boleto';
                if (session.student) {
                    const responseText = await processBoleto(targetHash, session, session.student.id, session.student.nome);
                    const greeting = await getGreetingMessage(targetHash, session.student.id, session.student.nome);
                    return res.json({ 
                        response: responseText,
                        options: greeting.options,
                        isIdentified: true
                    });
                } else {
                    session.step = 'AWAITING_IDENTIFICATION';
                    return res.json({ 
                        response: 'Ótimo! Vou consultar seus boletos. Por favor digite o **CPF** ou o **E-mail** (do aluno ou responsável) para começar.',
                        options: [],
                        isIdentified: false
                    });
                }
            } else if (selectedOption.id === 'boletim') {
                session.intent = 'boletim';
                if (session.student) {
                    return res.json(await handleBoletimCourseSelection(targetHash, session));
                } else {
                    session.step = 'AWAITING_IDENTIFICATION';
                    return res.json({ 
                        response: 'Ótimo! Vou consultar seu boletim. Para começar, por favor digite o **CPF** ou o **E-mail** (do aluno ou responsável).',
                        options: [],
                        isIdentified: false
                    });
                }
            } else if (selectedOption.id === 'validador') {
                const config = (await ConfigService.getSchoolConfig(session.hash)) || {};
                const link = formatUrl((config.validador_certificado_link && config.validador_certificado_link.trim()) || 'https://suportedksoft.com.br/certificado/');
                const greeting = await getGreetingMessage(session.hash, session.student ? session.student.id : null, session.student ? session.student.nome : null);
                return res.json({
                    response: `Clique no link a seguir para validar seu certificado:\n[Validador de certificado](${link})`,
                    options: greeting.options,
                    isIdentified: !!session.student,
                    redirectUrl: null
                });
            } else if (selectedOption.id === 'cadastro') {
                const config = (await ConfigService.getSchoolConfig(session.hash)) || {};
                const greeting = await getGreetingMessage(session.hash, session.student ? session.student.id : null, session.student ? session.student.nome : null);

                const schools = await ConfigService.getFranchiseSchools(session.hash);
                if (schools && schools.length > 1) {
                    const { courses, incompleteCourses } = await fetchFranchiseCoursesForCadastro(schools);
                    if (courses.length > 0) {
                        session.step = 'CADASTRO_COURSE_SELECTION';
                        session.cadastroCourses = courses;
                        session.allCadastroSchools = schools;
                        session.cadastroIncompleteCourses = incompleteCourses;

                        const coursePrompt = buildCadastroCoursePrompt(courses, incompleteCourses);
                        session.availableOptions = coursePrompt.options;

                        return res.json({
                            response: coursePrompt.responseText,
                            options: coursePrompt.options,
                            isIdentified: false,
                            redirectUrl: null
                        });
                    }

                    // Fallback caso nenhuma escola possua pacotes/permissão na API: lista todas as escolas diretamente
                    session.step = 'CADASTRO_SCHOOL_SELECTION';
                    session.franchiseSchools = schools;
                    delete session.selectedCadastroCourse;

                    const schoolPrompt = buildCadastroSchoolPrompt(schools);
                    session.availableOptions = schoolPrompt.options;

                    return res.json({
                        response: schoolPrompt.responseText,
                        options: schoolPrompt.options,
                        isIdentified: false,
                        redirectUrl: null
                    });
                }
                const singleSchool = schools && schools.length === 1 ? schools[0] : null;
                const rawCadastroLink = (singleSchool && singleSchool.cadastro_interessados_link) || config.cadastro_interessados_link || '';
                const redirectUrl = rawCadastroLink.toString().trim() !== ''
                    ? formatUrl(rawCadastroLink.toString())
                    : null;
                if (redirectUrl) {
                    return res.json({
                        response: `Clique no link a seguir para se cadastrar:\n[Quero conhecer os cursos](${redirectUrl})\n\nEm breve um atendente retornará o contato 😉`,
                        options: greeting.options,
                        isIdentified: !!session.student,
                        redirectUrl: null
                    });
                } else {
                    const atendimentoNumber = ((singleSchool && singleSchool.atendimento_numero) || config.atendimento_numero || '').toString().trim();
                    const cadastroOptions = [];
                    let responseText = `Fale com um atendente da escola para realizar seu cadastro.`;
                    
                    let optIndex = 1;
                    if (atendimentoNumber) {
                        cadastroOptions.push({
                            id: 'atendente',
                            label: 'Falar com atendente',
                            url: null
                        });
                        responseText += `\n\n${optIndex} - **Falar com atendente**`;
                        optIndex++;
                    }
                    
                    cadastroOptions.push({
                        id: 'sair',
                        label: 'Sair',
                        url: null
                    });
                    responseText += `\n${optIndex} - **Sair**`;
                    responseText += "\n\nDigite a opção desejada👇";
                    
                    session.step = 'CADASTRO_REDIRECT';
                    session.availableOptions = cadastroOptions;
                    
                    return res.json({
                        response: responseText,
                        options: cadastroOptions,
                        isIdentified: false,
                        redirectUrl: null
                    });
                }
            } else if (selectedOption.id === 'atendente') {
                const config = (await ConfigService.getSchoolConfig(session.hash)) || {};
                const greeting = await getGreetingMessage(session.hash, session.student ? session.student.id : null, session.student ? session.student.nome : null);

                if (session.targetSchool && session.targetSchool.atendimento_numero) {
                    const number = session.targetSchool.atendimento_numero.replace(/\D/g, '');
                    const responseText = number
                        ? `Clique nesse link para falar com um atendente da unidade **${session.targetSchool.nome_fantasia}** via whatsapp:\n[Abrir WhatsApp](https://wa.me/${number})`
                        : `Desculpe, o número de atendimento não está configurado.`;
                    return res.json({
                        response: responseText,
                        options: greeting.options,
                        isIdentified: !!session.student
                    });
                }

                const schools = await ConfigService.getFranchiseSchools(session.hash);
                const schoolsWithPhone = (schools || []).filter(s => s.atendimento_numero && s.atendimento_numero.replace(/\D/g, '') !== '');

                if (schoolsWithPhone.length > 1) {
                    session.step = 'ATENDENTE_SCHOOL_SELECTION';
                    session.atendenteSchools = schoolsWithPhone;

                    let responseText = "Selecione a unidade que deseja falar com um atendente:\n\n";
                    schoolsWithPhone.forEach((s, idx) => {
                        responseText += `${idx + 1} - **${s.nome_fantasia}**\n`;
                    });
                    const schoolOptions = schoolsWithPhone.map(s => ({
                        id: `atendente_school_${s.schoolKey || s.hash}`,
                        label: s.nome_fantasia,
                        url: null
                    }));
                    schoolOptions.push({ id: 'sair', label: 'Sair', url: null });
                    responseText += `\n${schoolsWithPhone.length + 1} - **Sair**`;
                    responseText += "\n\nDigite a opção desejada👇";
                    session.availableOptions = schoolOptions;

                    return res.json({
                        response: responseText,
                        options: schoolOptions,
                        isIdentified: !!session.student
                    });
                }

                const rawNumber = (schoolsWithPhone.length === 1 ? schoolsWithPhone[0].atendimento_numero : config.atendimento_numero) || '';
                const number = rawNumber ? rawNumber.replace(/\D/g, '') : '';
                const responseText = number 
                    ? `Clique nesse link para falar com um atendente da escola via whatsapp:\n[Abrir WhatsApp](https://wa.me/${number})` 
                    : `Desculpe, o número de atendimento não está configurado.`;
                return res.json({
                    response: responseText,
                    options: greeting.options,
                    isIdentified: !!session.student
                });
            }
        } else {
            const greeting = await getGreetingMessage(session.hash, session.student ? session.student.id : null, session.student ? session.student.nome : null);
            
            const greetingsWords = ['oi', 'olá', 'ola', 'bom dia', 'boa tarde', 'boa noite', 'hey', 'hello', 'inicio', 'iniciar', 'start', 'menu', 'ajuda'];
            const isGreeting = greetingsWords.includes(cleanText);

            let responseText;
            if (session.justLoggedOut || isGreeting) {
                responseText = greeting.responseText;
            } else {
                responseText = `Desculpe, não entendi o que você quis dizer. 🤔\n\n${greeting.responseText}`;
            }
            session.justLoggedOut = false;

            return res.json({
                response: responseText,
                options: greeting.options,
                isIdentified: !!session.student
            });
        }
    }

    if (session.step === 'AWAITING_IDENTIFICATION') {
        const rawInput = text;

        try {
            // Busca conexões da franquia ou apenas a atual se for independente
            const schoolsToSearch = await ConfigService.getFranchiseSchools(session.hash);

            const searchPromises = schoolsToSearch.map(async (school) => {
                const apiToken = school.api_token || process.env.DKSOFT_API_TOKEN;
                if (!apiToken) {
                    console.warn(`[Identificação] Escola [${school.nome_fantasia}] sem Token da API DKSOFT cadastrado.`);
                    return [];
                }
                try {
                    const alunos = await DKSoftApiService.buscarAlunosIdentificacao(apiToken, rawInput);
                    return alunos.map(aluno => ({
                        ...aluno,
                        schoolKey: school.schoolKey || school.hash,
                        schoolHash: school.hash,
                        schoolName: school.nome_fantasia,
                        apiToken: apiToken,
                        atendimentoNumero: school.atendimento_numero || '',
                        cadastroLink: school.cadastro_interessados_link || ''
                    }));
                } catch (err) {
                    console.error(`Erro ao consultar API DKSoft da escola ${school.nome_fantasia}:`, err.message);
                    return [];
                }
            });

            const allResultsNested = await Promise.all(searchPromises);
            const allResults = allResultsNested.flat();

            const activeOrBlocked = allResults.filter(row => row.situacao !== 'I');

            if (allResults.length > 0 && activeOrBlocked.length === 0) {
                return res.json({ 
                    response: 'Não localizei o cadastro ativo',
                    options: [],
                    isIdentified: false
                });
            }

            if (activeOrBlocked.length === 0) {
                return res.json({ 
                    response: 'Hmmmm 🤔 \n\n Não encontrei nenhum aluno cadastrado com esse CPF, E-mail ou Telefone. 🔍\n\nPor favor, digite os dados novamente ou digite **Sair** para voltar ao início.',
                    options: [],
                    isIdentified: false
                });
            }

            const uniqueSchoolKeys = [...new Set(activeOrBlocked.map(row => row.schoolKey))];

            // Caso 1: Encontrado em apenas uma única escola/unidade
            if (uniqueSchoolKeys.length === 1) {
                const schoolMatches = activeOrBlocked.filter(row => row.schoolKey === uniqueSchoolKeys[0]);
                const matchedMeta = schoolMatches[0];
                session.targetSchoolHash = matchedMeta.schoolHash;
                session.targetSchool = {
                    schoolKey: matchedMeta.schoolKey,
                    hash: matchedMeta.schoolHash,
                    nome_fantasia: matchedMeta.schoolName,
                    api_token: matchedMeta.apiToken,
                    atendimento_numero: matchedMeta.atendimentoNumero,
                    cadastro_interessados_link: matchedMeta.cadastroLink
                };

                if (schoolMatches.length === 1) {
                    const row = schoolMatches[0];
                    if (row.situacao === 'B') {
                        const blocked = await getBlockedResponse(session.targetSchoolHash, session.targetSchool);
                        session.student = null;
                        session.step = 'BLOCKED_REDIRECT';
                        session.availableOptions = blocked.options;
                        return res.json(blocked);
                    }

                    session.student = { 
                        id: row.id_aluno, 
                        nome: row.nome,
                        email: row.email || '',
                        dataNascimento: row.data_nascimento || null,
                        matricula: row.matricula || '',
                        situacao: row.situacao
                    };

                    const targetHash = session.targetSchoolHash;
                    if (session.intent === 'boletim') {
                        return res.json(await handleBoletimCourseSelection(targetHash, session));
                    }

                    session.step = 'WELCOME';
                    
                    let responseText = '';
                    if (session.intent === 'boleto') {
                        responseText = await processBoleto(targetHash, session, session.student.id, session.student.nome);
                    }

                    const greeting = await getGreetingMessage(session.hash, session.student.id, session.student.nome);
                    return res.json({ 
                        response: responseText,
                        options: greeting.options,
                        isIdentified: true
                    });
                } else {
                    // Múltiplos alunos (irmãos) na mesma escola
                    session.students = schoolMatches.map(row => ({ 
                        id: row.id_aluno, 
                        nome: row.nome,
                        email: row.email || '',
                        dataNascimento: row.data_nascimento || null,
                        matricula: row.matricula || '',
                        situacao: row.situacao
                    }));
                    session.step = 'AWAITING_STUDENT_SELECTION';

                    let listResponse = 'Encontrei mais de um aluno associado a esses dados. Por favor, escolha qual aluno você deseja consultar digitando o número correspondente:\n\n';
                    session.students.forEach((s, idx) => {
                        listResponse += `${idx + 1} - **${s.nome}**\n`;
                    });
                    listResponse += '\nDigite apenas o número da opção (ex: "1" ou "2").';

                    const studentOptions = session.students.map((s, idx) => ({
                        id: `student_${s.id}`,
                        label: s.nome
                    }));

                    return res.json({ 
                        response: listResponse,
                        options: studentOptions,
                        isIdentified: false
                    });
                }
            } else {
                // Caso 2: Encontrado em múltiplas escolas da franquia
                session.matchingStudents = activeOrBlocked;
                
                const uniqueSchools = [];
                const seenKeys = new Set();
                for (const match of activeOrBlocked) {
                    if (!seenKeys.has(match.schoolKey)) {
                        seenKeys.add(match.schoolKey);
                        uniqueSchools.push({
                            schoolKey: match.schoolKey,
                            hash: match.schoolHash,
                            name: match.schoolName,
                            api_token: match.apiToken,
                            atendimento_numero: match.atendimentoNumero,
                            cadastro_interessados_link: match.cadastroLink
                        });
                    }
                }
                session.matchingSchools = uniqueSchools;
                session.step = 'AWAITING_UNIT_SELECTION';

                let listResponse = 'Identifiquei seu cadastro em mais de uma unidade. Por favor, escolha qual delas você deseja acessar digitando o número correspondente:\n\n';
                uniqueSchools.forEach((s, idx) => {
                    listResponse += `${idx + 1} - **${s.name}**\n`;
                });
                listResponse += '\nDigite apenas o número da opção (ex: "1" ou "2").';

                const unitOptions = uniqueSchools.map((s, idx) => ({
                    id: `school_${s.schoolKey}`,
                    label: s.name,
                    value: String(idx + 1)
                }));

                return res.json({ 
                    response: listResponse,
                    options: unitOptions,
                    isIdentified: false
                });
            }

        } catch (err) {
            console.error('Erro ao consultar API DKSoft:', err);
            return res.json({ 
                response: 'Ops, estou com dificuldade para consultar a API no momento 😕.',
                options: [],
                isIdentified: false
            });
        }
    }

    if (session.step === 'AWAITING_UNIT_SELECTION') {
        const choice = parseInt(text);
        if (isNaN(choice) || choice < 1 || choice > session.matchingSchools.length) {
            const unitOptions = session.matchingSchools.map((s, idx) => ({
                id: `school_${s.schoolKey}`,
                label: s.name,
                value: String(idx + 1)
            }));
            return res.json({ 
                response: `Opção inválida. Por favor, escolha um número de 1 a ${session.matchingSchools.length} correspondente à unidade desejada.`,
                options: unitOptions,
                isIdentified: false
            });
        }

        const selectedSchool = session.matchingSchools[choice - 1];
        session.targetSchoolHash = selectedSchool.hash;
        session.targetSchool = {
            schoolKey: selectedSchool.schoolKey,
            hash: selectedSchool.hash,
            nome_fantasia: selectedSchool.name,
            api_token: selectedSchool.api_token,
            atendimento_numero: selectedSchool.atendimento_numero,
            cadastro_interessados_link: selectedSchool.cadastro_interessados_link
        };

        // Filtra os alunos correspondentes apenas para a escola selecionada
        const schoolMatches = session.matchingStudents.filter(row => row.schoolKey === selectedSchool.schoolKey);

        // Limpa variáveis temporárias
        delete session.matchingSchools;
        delete session.matchingStudents;

        if (schoolMatches.length === 1) {
            const row = schoolMatches[0];
            if (row.situacao === 'B') {
                const blocked = await getBlockedResponse(session.targetSchoolHash, session.targetSchool);
                session.student = null;
                session.step = 'BLOCKED_REDIRECT';
                session.availableOptions = blocked.options;
                return res.json(blocked);
            }

            session.student = { 
                id: row.id_aluno, 
                nome: row.nome,
                email: row.email || '',
                dataNascimento: row.data_nascimento || null,
                matricula: row.matricula || '',
                situacao: row.situacao
            };

            const targetHash = session.targetSchoolHash;
            if (session.intent === 'boletim') {
                return res.json(await handleBoletimCourseSelection(targetHash, session));
            }

            let responseText = '';
            if (session.intent === 'boleto') {
                responseText = await processBoleto(targetHash, session, session.student.id, session.student.nome);
            }

            const greeting = await getGreetingMessage(session.hash, session.student.id, session.student.nome);
            session.step = 'WELCOME';
            return res.json({ 
                response: responseText,
                options: greeting.options,
                isIdentified: true
            });
        } else {
            // Múltiplos alunos (irmãos) na unidade selecionada
            session.students = schoolMatches.map(row => ({ 
                id: row.id_aluno, 
                nome: row.nome,
                email: row.email || '',
                dataNascimento: row.data_nascimento || null,
                matricula: row.matricula || '',
                situacao: row.situacao
            }));
            session.step = 'AWAITING_STUDENT_SELECTION';

            let listResponse = 'Encontrei mais de um aluno associado a esses dados nessa unidade. Por favor, escolha qual aluno você deseja consultar digitando o número correspondente:\n\n';
            session.students.forEach((s, idx) => {
                listResponse += `${idx + 1} - **${s.nome}**\n`;
            });
            listResponse += '\nDigite apenas o número da opção (ex: "1" ou "2").';

            const studentOptions = session.students.map((s, idx) => ({
                id: `student_${s.id}`,
                label: s.nome
            }));

            return res.json({ 
                response: listResponse,
                options: studentOptions,
                isIdentified: false
            });
        }
    }

    if (session.step === 'AWAITING_STUDENT_SELECTION') {
        const choice = parseInt(text);
        if (isNaN(choice) || choice < 1 || choice > session.students.length) {
            const studentOptions = session.students.map((s, idx) => ({
                id: `student_${s.id}`,
                label: s.nome
            }));
            return res.json({ 
                response: `Opção inválida. Por favor, escolha um número de 1 a ${session.students.length} correspondente ao aluno desejado.`,
                options: studentOptions,
                isIdentified: false
            });
        }

        const selected = session.students[choice - 1];
        const targetHash = session.targetSchoolHash || session.hash;
        if (selected.situacao === 'B') {
            const blocked = await getBlockedResponse(targetHash, session.targetSchool);
            session.student = null;
            session.step = 'BLOCKED_REDIRECT';
            session.availableOptions = blocked.options;
            return res.json(blocked);
        }

        session.student = selected;

        if (session.intent === 'boletim') {
            return res.json(await handleBoletimCourseSelection(targetHash, session));
        }

        session.step = 'WELCOME';

        let responseText = '';
        if (session.intent === 'boleto') {
            responseText = await processBoleto(targetHash, session, session.student.id, session.student.nome);
        }

        const greeting = await getGreetingMessage(session.hash, session.student.id, session.student.nome);
        return res.json({ 
            response: responseText,
            options: greeting.options,
            isIdentified: true
        });
    }

    if (session.step === 'AWAITING_COURSE_SELECTION') {
        const choice = parseInt(text);
        if (isNaN(choice) || choice < 1 || choice > session.courses.length) {
            const courseOptions = session.courses.map((c, idx) => ({
                id: `course_${c.id}`,
                label: c.nome
            }));
            return res.json({ 
                response: `Opção inválida. Por favor, escolha um número de 1 a ${session.courses.length} correspondente ao curso desejado.`,
                options: courseOptions,
                isIdentified: true
            });
        }

        const selectedCourse = session.courses[choice - 1];
        const targetHash = session.targetSchoolHash || session.hash;
        return res.json(await showBoletimForCourse(targetHash, session, selectedCourse));
    }
    } catch (err) {
        console.error('Erro grave no processamento do chatHandler:', err);
        try {
            return res.status(500).json({ error: 'Erro interno ao processar mensagem.' });
        } catch (resErr) {}
    } finally {
        if (sessions[sessionId]) {
            sessions[sessionId].isProcessing = false;
        }
    }
}

app.post('/api/chat', chatHandler);

async function processChatMessage(sessionId, message, hash) {
    return new Promise((resolve) => {
        const req = { body: { sessionId, message, hash, isWhatsApp: true } };
        const res = {
            status: () => res,
            json: (data) => resolve(data)
        };
        chatHandler(req, res).catch(err => {
            console.error('Erro no processamento interno do chat:', err);
            resolve({ response: 'Desculpe, ocorreu um erro interno.', options: [], isIdentified: false });
        });
    });
}

// CONTROLE DE ACESSO ADMINISTRATIVO PARA FRANQUIAS
const activeAdminTokens = new Set();

function requireAdminAuth(req, res, next) {
    const token = req.headers['x-admin-token'];
    if (!token || !activeAdminTokens.has(token)) {
        return res.status(401).json({ error: 'NÃO_AUTORIZADO', message: 'Acesso negado. Faça login.' });
    }
    next();
}

// Servir a página administrativa de franquias
app.get('/admin/franquias', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'admin_franquias.html'));
});

// Login do suporte
app.post('/api/admin/franquias/login', (req, res) => {
    const { code, password } = req.body;
    const adminCode = process.env.ADMIN_CODE;
    const adminPassword = process.env.ADMIN_PASSWORD;
    if (!adminCode || !adminPassword) {
        console.error('Erro de configuração: ADMIN_CODE ou ADMIN_PASSWORD não estão definidas no arquivo .env');
        return res.status(500).json({ error: 'CONFIG_ERROR', message: 'Configuração de autenticação pendente no servidor.' });
    }
    if (code === adminCode && password === adminPassword) {
        const token = crypto.randomBytes(32).toString('hex');
        activeAdminTokens.add(token);
        return res.json({ success: true, token });
    }
    return res.status(401).json({ error: 'LOGIN_INVALIDO', message: 'Código ou senha incorretos.' });
});

// Logout do suporte
app.post('/api/admin/franquias/logout', (req, res) => {
    const token = req.headers['x-admin-token'];
    if (token) {
        activeAdminTokens.delete(token);
    }
    res.json({ success: true });
});

// Listar franquias (e contagem de escolas)
app.get('/api/admin/franquias', requireAdminAuth, async (req, res) => {
    try {
        await ConfigService.ensureSchemaReady();
        const pool = ConfigService.getCentralPool();
        const [rows] = await pool.execute(`
            SELECT 
                f.id, 
                f.nome, 
                f.dia_vencimento, 
                f.created_at,
                CASE 
                    WHEN COUNT(DISTINCT fe.id) > COUNT(DISTINCT e.id_atendimento) THEN COUNT(DISTINCT fe.id)
                    ELSE COUNT(DISTINCT e.id_atendimento)
                END AS total_escolas,
                COALESCE(
                    NULLIF(GROUP_CONCAT(DISTINCT fe.nome_fantasia SEPARATOR '\n'), ''),
                    GROUP_CONCAT(DISTINCT CONCAT(e.id_atendimento, ' - ', e.nome_fantasia) SEPARATOR '\n')
                ) AS lista_escolas
            FROM franquias f
            LEFT JOIN escola_configs e ON e.franquia_id = f.id
            LEFT JOIN franquia_escolas fe ON fe.franquia_id = f.id
            GROUP BY f.id, f.nome, f.dia_vencimento, f.created_at
            ORDER BY f.nome ASC
        `);
        res.json(rows);
    } catch (err) {
        console.error('Erro ao listar franquias:', err);
        res.status(500).json({ error: 'ERRO_INTERNO', message: err.message });
    }
});

// Criar franquia
app.post('/api/admin/franquias', requireAdminAuth, async (req, res) => {
    const { nome, dia_vencimento } = req.body;
    if (!nome || !nome.trim()) {
        return res.status(400).json({ error: 'DADO_INVALIDO', message: 'Nome da franquia é obrigatório.' });
    }
    const diaVenc = dia_vencimento ? parseInt(dia_vencimento) : null;
    try {
        const pool = ConfigService.getCentralPool();
        const [result] = await pool.execute('INSERT INTO franquias (nome, dia_vencimento) VALUES (?, ?)', [nome.trim(), diaVenc]);
        res.json({ id: result.insertId, nome: nome.trim(), dia_vencimento: diaVenc, total_escolas: 0 });
    } catch (err) {
        console.error('Erro ao criar franquia:', err);
        res.status(500).json({ error: 'ERRO_INTERNO', message: err.message });
    }
});

// Obter opções das escolas da franquia
app.get('/api/admin/franquias/:id/options', requireAdminAuth, async (req, res) => {
    const { id } = req.params;
    try {
        const pool = ConfigService.getCentralPool();
        const [rows] = await pool.execute(`
            SELECT show_financeiro, show_horarios, show_boletim, show_plataforma, 
                   show_conteudo, show_validador, show_interessados, show_todas_parcelas
            FROM escola_configs
            WHERE franquia_id = ?
            LIMIT 1
        `, [id]);

        if (rows.length > 0) {
            const r = rows[0];
            return res.json({
                show_financeiro: r.show_financeiro !== 0 && r.show_financeiro !== false,
                show_horarios: r.show_horarios !== 0 && r.show_horarios !== false,
                show_boletim: r.show_boletim !== 0 && r.show_boletim !== false,
                show_plataforma: r.show_plataforma !== 0 && r.show_plataforma !== false,
                show_conteudo: r.show_conteudo !== 0 && r.show_conteudo !== false,
                show_validador: r.show_validador !== 0 && r.show_validador !== false,
                show_interessados: r.show_interessados !== 0 && r.show_interessados !== false,
                show_todas_parcelas: r.show_todas_parcelas !== 0 && r.show_todas_parcelas !== false
            });
        }

        res.json({
            show_financeiro: true,
            show_horarios: true,
            show_boletim: true,
            show_plataforma: true,
            show_conteudo: true,
            show_validador: true,
            show_interessados: true,
            show_todas_parcelas: true
        });
    } catch (err) {
        console.error('Erro ao buscar opções da franquia:', err);
        res.status(500).json({ error: 'ERRO_INTERNO', message: err.message });
    }
});

// Atualizar opções em lote para todas as escolas da franquia
app.put('/api/admin/franquias/:id/options', requireAdminAuth, async (req, res) => {
    const { id } = req.params;
    const { 
        show_financeiro, show_horarios, show_boletim, show_plataforma, 
        show_conteudo, show_validador, show_interessados, show_todas_parcelas 
    } = req.body;

    try {
        const pool = ConfigService.getCentralPool();
        await pool.execute(`
            UPDATE escola_configs
            SET show_financeiro = ?,
                show_horarios = ?,
                show_boletim = ?,
                show_plataforma = ?,
                show_conteudo = ?,
                show_validador = ?,
                show_interessados = ?,
                show_todas_parcelas = ?
            WHERE franquia_id = ?
        `, [
            show_financeiro !== false,
            show_horarios !== false,
            show_boletim !== false,
            show_plataforma !== false,
            show_conteudo !== false,
            show_validador !== false,
            show_interessados !== false,
            show_todas_parcelas !== false,
            id
        ]);

        // Invalida o cache de todas as escolas dessa franquia
        const [schools] = await pool.execute('SELECT id_atendimento, hash FROM escola_configs WHERE franquia_id = ?', [id]);
        for (const s of schools) {
            ConfigService.invalidateCache(s.id_atendimento);
            if (s.hash) ConfigService.invalidateCache(s.hash);
        }

        res.json({ success: true, count: schools.length });
    } catch (err) {
        console.error('Erro ao atualizar opções da franquia:', err);
        res.status(500).json({ error: 'ERRO_INTERNO', message: err.message });
    }
});

// Editar franquia
app.put('/api/admin/franquias/:id', requireAdminAuth, async (req, res) => {
    const { id } = req.params;
    const { nome, dia_vencimento } = req.body;
    if (!nome || !nome.trim()) {
        return res.status(400).json({ error: 'DADO_INVALIDO', message: 'Nome da franquia é obrigatório.' });
    }
    const diaVenc = dia_vencimento ? parseInt(dia_vencimento) : null;
    try {
        const pool = ConfigService.getCentralPool();
        await pool.execute('UPDATE franquias SET nome = ?, dia_vencimento = ? WHERE id = ?', [nome.trim(), diaVenc, id]);
        
        // Invalida o cache de todas as escolas da franquia modificada
        const [schools] = await pool.execute('SELECT id_atendimento FROM escola_configs WHERE franquia_id = ?', [id]);
        for (const s of schools) {
            ConfigService.invalidateCache(s.id_atendimento);
        }

        res.json({ success: true });
    } catch (err) {
        console.error('Erro ao atualizar franquia:', err);
        res.status(500).json({ error: 'ERRO_INTERNO', message: err.message });
    }
});

// Excluir franquia
app.delete('/api/admin/franquias/:id', requireAdminAuth, async (req, res) => {
    const { id } = req.params;
    try {
        await ConfigService.ensureSchemaReady();
        const pool = ConfigService.getCentralPool();
        const [schools] = await pool.execute('SELECT id_atendimento, hash FROM escola_configs WHERE franquia_id = ?', [id]);
        // Remove associação nas escola_configs e franquia_escolas
        await pool.execute('UPDATE escola_configs SET franquia_id = NULL WHERE franquia_id = ?', [id]);
        await pool.execute('UPDATE franquia_escolas SET franquia_id = NULL WHERE franquia_id = ?', [id]);
        // Remove a franquia
        await pool.execute('DELETE FROM franquias WHERE id = ?', [id]);
        for (const s of schools) {
            ConfigService.invalidateCache(s.id_atendimento);
            if (s.hash) ConfigService.invalidateCache(s.hash);
        }
        res.json({ success: true });
    } catch (err) {
        console.error('Erro ao excluir franquia:', err);
        res.status(500).json({ error: 'ERRO_INTERNO', message: err.message });
    }
});

// Listar escolas para mapeamento de franquia
app.get('/api/admin/franquias/schools', requireAdminAuth, async (req, res) => {
    try {
        const pool = ConfigService.getCentralPool();
        const [rows] = await pool.execute(`
            SELECT id_atendimento, nome_fantasia, franquia_id 
            FROM escola_configs 
            ORDER BY nome_fantasia ASC
        `);
        res.json(rows);
    } catch (err) {
        console.error('Erro ao listar escolas:', err);
        res.status(500).json({ error: 'ERRO_INTERNO', message: err.message });
    }
});

// Associar escola a uma franquia
app.post('/api/admin/franquias/schools/associate', requireAdminAuth, async (req, res) => {
    const { id_atendimento, franquia_id } = req.body;
    if (!id_atendimento) {
        return res.status(400).json({ error: 'DADO_INVALIDO', message: 'ID da escola é obrigatório.' });
    }
    try {
        const pool = ConfigService.getCentralPool();
        const fid = franquia_id ? parseInt(franquia_id) : null;
        await pool.execute('UPDATE escola_configs SET franquia_id = ? WHERE id_atendimento = ?', [fid, id_atendimento]);
        
        // Invalida o cache da escola no ConfigService
        ConfigService.invalidateCache(id_atendimento);
        
        res.json({ success: true });
    } catch (err) {
        console.error('Erro ao associar escola à franquia:', err);
        res.status(500).json({ error: 'ERRO_INTERNO', message: err.message });
    }
});

// Helper somente-leitura para identificar o id_atendimento e cnpj de uma unidade a partir dos dados da API DKSOFT
async function resolveSchoolIdFromEmpresa(empresa, mainConfig) {
    if (!empresa) return null;
    const directId = empresa.id_atendimento || empresa.id_cliente || empresa.codigo;
    const empresaCnpj = (empresa.cnpj || '').toString().trim();

    if (directId && /^\d+$/.test(String(directId))) {
        const numId = parseInt(directId);
        try {
            const centralPool = ConfigService.getCentralPool();
            const [localRows] = await centralPool.execute(
                'SELECT id_atendimento, cnpj FROM escola_configs WHERE id_atendimento = ? LIMIT 1',
                [numId]
            );
            if (localRows.length > 0) {
                return { id_atendimento: localRows[0].id_atendimento, cnpj: empresaCnpj || localRows[0].cnpj || '' };
            }
        } catch (localErr) {}

        // Consulta somente-leitura no dksoft19 para confirmar se empresa.codigo corresponde a TCLIENTES.id_cliente
        try {
            const dkPool = ConfigService.getDksoftPool();
            const [dkRows] = await dkPool.execute(
                'SELECT id_cliente, cnpj FROM TCLIENTES WHERE id_cliente = ? LIMIT 1',
                [numId]
            );
            if (dkRows.length > 0) {
                return { id_atendimento: dkRows[0].id_cliente, cnpj: empresaCnpj || dkRows[0].cnpj || '' };
            }
        } catch (dkErr) {
            console.warn('[API Escola] Aviso ao consultar id_cliente no dksoft19 (somente leitura):', dkErr.message);
        }

        if (empresa.id_atendimento || empresa.id_cliente) {
            return { id_atendimento: numId, cnpj: empresaCnpj };
        }
    }

    const cleanCnpj = empresaCnpj.replace(/\D/g, '');
    if (cleanCnpj) {
        try {
            const centralPool = ConfigService.getCentralPool();
            const [localRows] = await centralPool.execute(
                "SELECT id_atendimento, cnpj FROM escola_configs WHERE REPLACE(REPLACE(REPLACE(REPLACE(cnpj, '.', ''), '/', ''), '-', ''), ' ', '') = ? LIMIT 1",
                [cleanCnpj]
            );
            if (localRows.length > 0) {
                return { id_atendimento: localRows[0].id_atendimento, cnpj: empresaCnpj || localRows[0].cnpj || '' };
            }
        } catch (localErr) {}

        // Consulta somente-leitura no dksoft19 para descobrir o id_cliente pelo CNPJ
        try {
            const dkPool = ConfigService.getDksoftPool();
            const [dkRows] = await dkPool.execute(
                "SELECT id_cliente, cnpj FROM TCLIENTES WHERE REPLACE(REPLACE(REPLACE(REPLACE(cnpj, '.', ''), '/', ''), '-', ''), ' ', '') = ? ORDER BY (dkapp = 'S') DESC, (situacao = 'A') DESC LIMIT 1",
                [cleanCnpj]
            );
            if (dkRows.length > 0) {
                return { id_atendimento: dkRows[0].id_cliente, cnpj: empresaCnpj || dkRows[0].cnpj || '' };
            }
        } catch (dkErr) {
            console.warn('[API Escola] Aviso ao consultar CNPJ no dksoft19 (somente leitura):', dkErr.message);
        }
    }

    const nomeApi = (empresa.nome_fantasia || empresa.razao_social || '').toString().trim().toLowerCase();
    if (mainConfig && mainConfig.nome_fantasia && nomeApi && mainConfig.nome_fantasia.toString().trim().toLowerCase() === nomeApi) {
        return { id_atendimento: mainConfig.id_atendimento, cnpj: empresaCnpj || mainConfig.cnpj || '' };
    }

    return null;
}

async function clearOptionsCache(school) {
    if (!school) return;
    if (school.hash) delete globalOptionsCache[school.hash];
    if (school.id_atendimento) delete globalOptionsCache[String(school.id_atendimento)];
    if (school.franquia_id) {
        try {
            const pool = ConfigService.getCentralPool();
            const [rows] = await pool.execute('SELECT id_atendimento, hash FROM escola_configs WHERE franquia_id = ?', [school.franquia_id]);
            for (const r of rows) {
                if (r.hash) delete globalOptionsCache[r.hash];
                if (r.id_atendimento) delete globalOptionsCache[String(r.id_atendimento)];
            }
        } catch (err) {}
    }
}

// ROTAS DE CONFIGURAÇÃO DO BANCO DE DADOS
app.get('/api/config', async (req, res) => {
    const hash = req.query.i || req.query.hash;
    try {
        if (hash) {
            let school = await ConfigService.getSchoolConfig(hash);
            if (!school) {
                return res.status(404).json({ error: 'SCHOOL_NOT_FOUND', message: 'Escola não encontrada.' });
            }
            school = await ConfigService.checkAndSyncSchoolPaymentOnDemand(school, true);
            const paymentStatus = getSchoolPaymentStatus(school);
            if (paymentStatus.blocked) {
                return res.status(403).json({
                    error: 'PAYMENT_BLOCKED',
                    message: 'Mensalidade em aberto. Regularize seu chatbot acessando o Portal do Cliente.'
                });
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
                schools: Array.isArray(school.schools) ? school.schools : [],
                api_token: (school.api_token || school.api_keys || '').toString().trim(),
                portal_aluno_link: school.portal_aluno_link,
                cadastro_interessados_link: school.cadastro_interessados_link,
                validador_certificado_link: school.validador_certificado_link,
                theme: school.theme,
                emoji: school.emoji,
                show_financeiro: school.show_financeiro,
                show_boletim: school.show_boletim,
                show_validador: school.show_validador,
                show_interessados: school.show_interessados,
                show_todas_parcelas: school.show_todas_parcelas,
                atendimento_numero: school.atendimento_numero,
                widget_position: school.widget_position,
                widget_text: school.widget_text,
                vencimento: school.vencimento,
                overdue: paymentStatus.overdue,
                blocked: paymentStatus.blocked
            };
            return res.json(sanitizedSchool);
        }
        // Fallback para config padrão
        res.json({
            api_token: '',
            is_franchise: false,
            nome_franquia: '',
            suggested_nome_franquia: '',
            schools: [],
            portal_aluno_link: 'https://portal.dksoft.com.br/',
            cadastro_interessados_link: '',
            validador_certificado_link: 'https://suportedksoft.com.br/certificado/',
            theme: 'indigo',
            emoji: '🤖',
            show_financeiro: true,
            show_boletim: true,
            show_validador: true,
            show_interessados: true,
            atendimento_numero: '',
            widget_position: 'right'
        });
    } catch (err) {
        console.error('Erro ao buscar configuração:', err);
        res.status(500).json({ error: 'Erro interno ao buscar as configurações.' });
    }
});

// Adiciona e valida uma nova escola pelo Token da API DKSOFT
app.post('/api/config/escolas', async (req, res) => {
    const hashParam = req.body.i || req.body.hash;
    const { api_token, cadastro_interessados_link, atendimento_numero } = req.body;

    if (!hashParam) {
        return res.status(400).json({ success: false, error: 'O código da escola é obrigatório.' });
    }

    const cleanToken = (api_token || '').toString().trim();
    if (!cleanToken) {
        return res.status(400).json({ success: false, error: 'Informe o Token da API DKSOFT.' });
    }

    try {
        const mainConfig = await ConfigService.getSchoolConfig(hashParam);
        if (!mainConfig) {
            return res.status(404).json({ success: false, error: 'Escola principal não encontrada.' });
        }

        // Valida o token e todas as rotas necessárias na API DKSOFT antes de adicionar
        const empresa = await DKSoftApiService.getEmpresa(cleanToken);
        if (!empresa || (!empresa.codigo && !empresa.nome_fantasia && !empresa.razao_social)) {
            return res.status(400).json({
                success: false,
                error: 'Token da API DKSOFT inválido ou empresa não localizada.'
            });
        }

        if (typeof DKSoftApiService.validateTokenPermissions === 'function') {
            const permCheck = await DKSoftApiService.validateTokenPermissions(cleanToken, {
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
        const codigoEmpresa = empresa.codigo ? parseInt(empresa.codigo) : null;
        const resolved = await resolveSchoolIdFromEmpresa(empresa, mainConfig);
        const linkedId = resolved ? resolved.id_atendimento : null;
        const empresaCnpj = ((empresa.cnpj || (resolved && resolved.cnpj) || '')).toString().trim();

        const updatedConfig = await ConfigService.addManagedSchool(hashParam, {
            api_token: cleanToken,
            nome_fantasia: nomeFantasia,
            codigo_empresa: codigoEmpresa,
            cnpj: empresaCnpj,
            id_atendimento_vinculado: linkedId,
            cadastro_interessados_link,
            atendimento_numero
        });

        await clearOptionsCache(updatedConfig);
        if (hashParam) delete globalOptionsCache[hashParam];

        res.json({
            success: true,
            message: `Escola "${nomeFantasia}" validada e adicionada com sucesso!`,
            is_franchise: !!updatedConfig.is_franchise,
            nome_franquia: updatedConfig.nome_franquia || '',
            suggested_nome_franquia: updatedConfig.suggested_nome_franquia || '',
            schools: updatedConfig.schools || []
        });
    } catch (err) {
        console.error('Erro ao validar/adicionar escola:', err);
        const statusCode = err.status === 401 ? 400 : 400;
        res.status(statusCode).json({
            success: false,
            error: err.message || 'Falha ao validar o token da API DKSOFT.'
        });
    }
});

// Testa a saúde da API DKSOFT (/api/v1/health) e a conexão/token de todas as escolas configuradas
app.get('/api/config/escolas/health', async (req, res) => {
    const hashParam = req.query.i || req.query.hash;
    if (!hashParam) {
        return res.status(400).json({ success: false, error: 'O código da escola é obrigatório.' });
    }

    try {
        const config = await ConfigService.getSchoolConfig(hashParam);
        if (!config) {
            return res.status(404).json({ success: false, error: 'Escola principal não encontrada.' });
        }

        let apiHealthy = false;
        let healthError = '';
        try {
            const health = await DKSoftApiService.checkHealth({ timeout: 5000 });
            apiHealthy = Boolean(health && health.status !== 'erro');
        } catch (err) {
            healthError = err.message || 'API DKSOFT indisponível.';
        }

        const schools = Array.isArray(config.schools) ? config.schools : [];
        const entries = [];
        for (const school of schools) {
            if (!apiHealthy) {
                entries.push([String(school.id), {
                    valid: false,
                    apiHealthy: false,
                    status: 'api_offline',
                    missingRoutes: [],
                    message: healthError || 'API DKSOFT indisponível.'
                }]);
                continue;
            }
            const result = await DKSoftApiService.testSchoolConnection(school.api_token, {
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
        res.json({ success: true, apiHealthy, results });
    } catch (err) {
        console.error('Erro ao testar saúde das escolas:', err);
        res.status(500).json({ success: false, error: 'Erro ao verificar a conexão das escolas.' });
    }
});

// Testa o token/conexão de uma escola específica da lista
app.post('/api/config/escolas/:schoolId/test', async (req, res) => {
    const hashParam = (req.body && (req.body.i || req.body.hash)) || req.query.i || req.query.hash;
    const { schoolId } = req.params;

    if (!hashParam) {
        return res.status(400).json({ success: false, error: 'O código da escola é obrigatório.' });
    }

    try {
        const config = await ConfigService.getSchoolConfig(hashParam);
        if (!config) {
            return res.status(404).json({ success: false, error: 'Escola principal não encontrada.' });
        }

        const schools = Array.isArray(config.schools) ? config.schools : [];
        const target = schools.find(s => String(s.id) === String(schoolId));
        if (!target) {
            return res.status(404).json({ success: false, error: 'Escola não encontrada na lista.' });
        }

        const testRes = await DKSoftApiService.testSchoolConnection(target.api_token, { timeout: 10000 });
        res.json({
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
        res.status(500).json({ success: false, valid: false, error: err.message || 'Erro ao testar token da escola.' });
    }
});

// Exclui uma escola da lista configurada no painel
app.delete('/api/config/escolas/:schoolId', async (req, res) => {
    const hashParam = req.query.i || req.query.hash || (req.body && (req.body.i || req.body.hash));
    const { schoolId } = req.params;

    if (!hashParam) {
        return res.status(400).json({ success: false, error: 'O código da escola principal é obrigatório.' });
    }

    try {
        const prevConfig = await ConfigService.getSchoolConfig(hashParam);
        const updatedConfig = await ConfigService.removeManagedSchool(hashParam, schoolId);
        await clearOptionsCache(prevConfig);
        await clearOptionsCache(updatedConfig);
        if (hashParam) delete globalOptionsCache[hashParam];

        res.json({
            success: true,
            message: 'Escola removida da lista.',
            is_franchise: !!updatedConfig.is_franchise,
            nome_franquia: updatedConfig.nome_franquia || '',
            suggested_nome_franquia: updatedConfig.suggested_nome_franquia || '',
            schools: updatedConfig.schools || []
        });
    } catch (err) {
        console.error('Erro ao remover escola:', err);
        res.status(400).json({ success: false, error: err.message || 'Erro ao excluir escola.' });
    }
});

app.post('/api/config', async (req, res) => {
    const hashParam = req.body.i || req.body.hash;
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
        show_interessados, 
        show_todas_parcelas, 
        atendimento_numero, 
        widget_position, 
        widget_text 
    } = req.body;
    
    if (!hashParam) {
        return res.status(400).json({ error: 'O id da escola é obrigatório.' });
    }

    try {
        const config = await ConfigService.getSchoolConfig(hashParam);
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
            validador_certificado_link: (validador_certificado_link && validador_certificado_link.trim()) ? validador_certificado_link.trim() : 'https://suportedksoft.com.br/certificado/',
            theme: theme || 'indigo',
            emoji: emoji || '🤖',
            show_financeiro: show_financeiro !== false,
            show_boletim: show_boletim !== false,
            show_validador: show_validador !== false,
            show_interessados: show_interessados !== false,
            show_todas_parcelas: show_todas_parcelas !== false,
            atendimento_numero: atendimento_numero !== undefined ? atendimento_numero : (config.atendimento_numero || ''),
            widget_position: widget_position || 'right',
            widget_text: widget_text || 'Posso ajudar?'
        };

        if (api_token !== undefined) {
            const cleanBodyToken = (api_token || '').toString().trim();
            if (cleanBodyToken && typeof DKSoftApiService.validateTokenPermissions === 'function') {
                const permCheck = await DKSoftApiService.validateTokenPermissions(cleanBodyToken, { timeout: 10000 });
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

        await ConfigService.saveSchoolConfig(configData);
        await ConfigService.updateManagedSchoolsAndFranchise(hashParam, {
            nome_franquia,
            schools,
            sharedConfig: configData
        });

        const freshConfig = await ConfigService.getSchoolConfig(hashParam);
        await clearOptionsCache(freshConfig);
        if (hashParam) delete globalOptionsCache[hashParam];

        res.json({
            success: true,
            message: 'Configurações gravadas com sucesso!',
            is_franchise: !!(freshConfig && freshConfig.is_franchise),
            nome_franquia: (freshConfig && freshConfig.nome_franquia) || '',
            suggested_nome_franquia: (freshConfig && freshConfig.suggested_nome_franquia) || '',
            schools: (freshConfig && freshConfig.schools) || []
        });
    } catch (err) {
        console.error('Erro ao salvar configuração:', err);
        res.status(500).json({ error: err.message || 'Erro interno ao salvar as configurações.' });
    }
});

// Retorna as informações do bot (Emoji e Nome Fantasia da Empresa)
app.get('/api/info', async (req, res) => {
    const hash = req.query.i || req.query.hash;
    let emoji = '🤖';
    let theme = 'indigo';
    let title = 'Assistente';
    let id_atendimento = '';
    let nome_fantasia = '';
    let logo = null;

    try {
        let school = hash ? await ConfigService.getSchoolConfig(hash) : null;
        if (hash && !school) {
            return res.status(404).json({
                error: 'SCHOOL_NOT_FOUND',
                message: 'Escola não encontrada.',
                blocked: true,
                blockedMessage: getOfflineMessage(emoji)
            });
        }

        // Verifica se a mensalidade está em dia na abertura do widget (se necessário)
        if (school) {
            school = await ConfigService.checkAndSyncSchoolPaymentOnDemand(school);
        }

        if (school) {
            emoji = school.emoji || '🤖';
            theme = school.theme || 'indigo';
            id_atendimento = school.id_atendimento ? String(school.id_atendimento).trim() : '';
            nome_fantasia = school.nome_fantasia ? String(school.nome_fantasia).trim() : '';
            if (school.is_franchise && school.nome_franquia && school.nome_franquia.trim() !== '') {
                title = `Assistente ${school.nome_franquia.trim()}`;
            } else {
                title = `Assistente ${school.nome_exibicao || nome_fantasia}`;
            }
        }

        const configured = await isChatbotConfigured(school);
        const paymentStatus = getSchoolPaymentStatus(school);
        const isBlocked = paymentStatus.blocked || !configured;
        const finalBlockedMessage = paymentStatus.blocked
            ? paymentStatus.blockedMessage
            : (!configured ? getOfflineMessage(emoji) : null);

        res.json({ 
            title, 
            emoji, 
            theme,
            id_atendimento,
            nome_fantasia,
            is_franchise: !!(school && school.is_franchise),
            nome_franquia: (school && school.nome_franquia) || '',
            logo,
            widget_position: school ? (school.widget_position || 'right') : 'right',
            widget_text: school ? (school.widget_text || 'Posso ajudar?') : 'Posso ajudar?',
            widget_width: 400,
            widget_height: 680,
            widget_side: 20,
            widget_bottom: 20,
            overdue: paymentStatus.overdue,
            blocked: isBlocked,
            blockedMessage: finalBlockedMessage
        });
    } catch (err) {
        console.error('Erro no api/info:', err);
        res.status(500).json({ error: 'Erro ao carregar informações.' });
    }
});

// Endpoint de validação centralizada de escolas
app.post('/api/escola/validar', async (req, res) => {
    const { id_atendimento, cnpj } = req.body;
    if (!id_atendimento || !cnpj) {
        return res.status(400).json({ error: 'ID da escola e CNPJ são obrigatórios.' });
    }

    try {
        let schoolDetails = null;

        // 1. Tenta buscar primeiro na base de configurações já cadastradas (instantâneo, sem timeout externo)
        try {
            const cleanInputCnpj = cnpj.replace(/\D/g, '');
            const existing = await ConfigService.getSchoolConfig(id_atendimento.trim());
            if (existing) {
                const cleanExistingCnpj = (existing.cnpj || '').replace(/\D/g, '');
                if (cleanInputCnpj === cleanExistingCnpj || existing.cnpj === cnpj.trim()) {
                    schoolDetails = {
                        id_cliente: existing.id_atendimento,
                        nome_fantasia: existing.nome_fantasia,
                        id_atendimento: existing.id_atendimento
                    };
                } else {
                    return res.status(400).json({ error: 'CNPJ incorreto. Se tiver dúvidas, entre em contato com o suporte.' });
                }
            }
        } catch (localCheckErr) {
            console.warn('[Validation] Erro na verificação local rápida:', localCheckErr.message);
        }

        // 2. Se não encontrou no banco local, valida na base central dksoft19 (Kinghost)
        if (!schoolDetails) {
            schoolDetails = await validateSchoolCentral(id_atendimento.trim(), cnpj.trim());
        }
        
        // Gera um hash único para a conexão
        const hash = crypto.createHash('sha256').update(schoolDetails.id_atendimento + '_' + schoolDetails.nome_fantasia + '_' + cnpj.trim()).digest('hex');

        // Verifica se a escola já tem configuração salva
        let existingConfig = await ConfigService.getSchoolConfig(hash);

        // Se já existe e está bloqueada por inadimplência, proíbe o login
        if (existingConfig) {
            existingConfig = await ConfigService.checkAndSyncSchoolPaymentOnDemand(existingConfig, true);
            const paymentStatus = getSchoolPaymentStatus(existingConfig);
            if (paymentStatus.blocked) {
                return res.status(403).json({
                    error: 'PAYMENT_BLOCKED',
                    message: 'Mensalidade em aberto. Regularize seu chatbot acessando o Portal do Cliente.'
                });
            }
        }

        const franchiseCtx = await ConfigService.findFranchiseContextForSchool(schoolDetails.id_cliente);
        const shouldInheritFranchise = Boolean(franchiseCtx && (!existingConfig || !existingConfig.franquia_id));
        const tpl = (shouldInheritFranchise && franchiseCtx.templateConfig) ? franchiseCtx.templateConfig : null;
        const matchedUnit = (shouldInheritFranchise && franchiseCtx.matchedUnit) ? franchiseCtx.matchedUnit : null;

        // Salva ou atualiza a escola no banco central (preserva configurações anteriores se existirem, ou herda da franquia)
        const configData = existingConfig ? {
            ...existingConfig,
            id_atendimento: schoolDetails.id_cliente,
            hash: hash,
            cnpj: cnpj.trim(),
            nome_fantasia: schoolDetails.nome_fantasia,
            ...(tpl ? {
                validador_certificado_link: tpl.validador_certificado_link || existingConfig.validador_certificado_link || 'https://suportedksoft.com.br/certificado/',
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
            cnpj: cnpj.trim(),
            nome_fantasia: schoolDetails.nome_fantasia,
            portal_aluno_link: 'https://portal.dksoft.com.br/',
            validador_certificado_link: (tpl && tpl.validador_certificado_link && tpl.validador_certificado_link.trim()) ? tpl.validador_certificado_link.trim() : 'https://suportedksoft.com.br/certificado/',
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

        await ConfigService.saveSchoolConfig(configData);

        if (shouldInheritFranchise && franchiseCtx.franquia_id) {
            const centralPool = ConfigService.getCentralPool();
            await centralPool.execute(
                'UPDATE escola_configs SET franquia_id = ? WHERE id_atendimento = ? AND franquia_id IS NULL',
                [franchiseCtx.franquia_id, schoolDetails.id_cliente]
            );
            await ConfigService.invalidateFranchiseCaches(franchiseCtx.franquia_id, [schoolDetails.id_cliente, hash]);
        }

        // Não inicializa o WhatsApp automaticamente no login; aguarda a ativação manual pelo painel config.
        const savedConfig = await ConfigService.getSchoolConfig(hash);
        if (!whatsappClients[hash]) {
            whatsappStatuses[hash] = 'DISCONNECTED';
        }

        res.json({
            success: true,
            id_atendimento: schoolDetails.id_atendimento,
            nome_fantasia: schoolDetails.nome_fantasia,
            hash: hash
        });
    } catch (err) {
        console.error('Erro na validação da escola:', err);
        if (err.message === 'DKAPP_INACTIVE') {
            try {
                const schoolIdInt = parseInt(id_atendimento);
                if (!isNaN(schoolIdInt)) {
                    const schools = await ConfigService.getAllSchools();
                    const existingSchool = schools.find(s => s.id_atendimento === schoolIdInt);
                    if (existingSchool) {
                        console.log(`[Validation API] Escola ID ${schoolIdInt} está inativa (DKAPP/Situação). Descomissionando e removendo do banco central...`);
                        await destroyWhatsAppClient(existingSchool.hash);
                        try {
                            await cleanSessionFolder(existingSchool.hash);
                        } catch (cleanErr) {}
                        await ConfigService.deleteSchoolConfig(schoolIdInt);
                    }
                }
            } catch (delErr) {
                console.error('[Validation API] Erro ao remover escola inativa no login:', delErr.message);
            }
            return res.status(403).json({ error: 'DKAPP_INACTIVE' });
        }

        const customMessages = [
            'ID da escola não localizado.',
            'CNPJ incorreto. Se tiver dúvidas, entre em contato com o suporte.',
            'Necessário ativar o DK Escolar Premium para utilizar o chatbot.'
        ];
        const errorMsg = (err && err.message && customMessages.includes(err.message)) 
            ? err.message 
            : 'Confira as informações preenchidas e tente novamente.';
        res.status(500).json({ error: errorMsg });
    }
});

// --- INTEGRAÇÃO COM BAILEYS (@whiskeysockets/baileys) MULTI-TENANT ---
const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const qrcode = require('qrcode');

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const logger = pino({ level: 'silent' });

// Fila de envio sequencial por escola para garantir ordem nas conversas
const sendQueues = {};

function queueSendMessage(schoolHash, fn) {
    if (!sendQueues[schoolHash]) {
        sendQueues[schoolHash] = Promise.resolve();
    }
    const next = sendQueues[schoolHash].then(async () => {
        try {
            return await fn();
        } catch (err) {
            throw err;
        }
    }).catch(() => {});
    
    sendQueues[schoolHash] = next;
    return next;
}

const whatsappClients = {};
const whatsappStatuses = {}; // hash -> status
const whatsappQrData = {}; // hash -> qrData
const isInitializingWhatsApp = {}; // hash -> boolean
const whatsappManualInitRequested = {}; // hash -> boolean
const lastManualMessageTime = {}; // recipientId -> timestamp
const sendingAutomatedFor = new Set(); // recipientId
const clientInitTime = {}; // hash -> timestamp (para estatísticas/manutenção)
const reconnectTimers = {}; // hash -> timeoutId (gerenciador de reconexão única)

function scheduleAutoReconnect(schoolHash, delayMs = 5000) {
    if (reconnectTimers[schoolHash]) {
        clearTimeout(reconnectTimers[schoolHash]);
        reconnectTimers[schoolHash] = null;
    }
    console.warn(`[WhatsApp - ${schoolHash}] Agendando reconexão automática em ${delayMs/1000}s...`);
    reconnectTimers[schoolHash] = setTimeout(async () => {
        reconnectTimers[schoolHash] = null;
        try {
            isInitializingWhatsApp[schoolHash] = false;
            const freshConfig = await ConfigService.getSchoolConfig(schoolHash);
            if (freshConfig) {
                await initWhatsApp(schoolHash, freshConfig);
            }
        } catch (reconErr) {
            console.error(`[WhatsApp - ${schoolHash}] Falha na reconexão automática:`, reconErr.message);
            isInitializingWhatsApp[schoolHash] = false;
        }
    }, delayMs);
}

// Helper para limpar as pastas de sessão do WhatsApp (suporta Baileys e legados)
async function cleanSessionFolder(schoolHash) {
    const sessionPath = path.join(__dirname, '.baileys_auth', `session_${schoolHash}`);
    const oldSessionPath = path.join(__dirname, '.wwebjs_auth', `session-dk_chatbot_session_${schoolHash}`);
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

// Helper para remover ouvintes e encerrar o soquete do WhatsApp (Baileys)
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
        const sessionDir = path.join(__dirname, '.baileys_auth', `session_${schoolHash}`);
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
                    const school = await ConfigService.getSchoolConfig(schoolHash);
                    const paymentStatus = getSchoolPaymentStatus(school);
                    if (paymentStatus.blocked) {
                        console.log(`[WhatsApp - ${schoolHash}] Mensagem de WhatsApp de ${remoteJid} ignorada: chatbot bloqueado.`);
                        return;
                    }
                    const configured = await isChatbotConfigured(school);
                    if (!configured) {
                        if (!sessions[remoteJid]) {
                            sessions[remoteJid] = { step: 'UNCONFIGURED_BLOCKED', blockedNotified: true };
                            const offlineMsg = getOfflineMessage((school && school.emoji) || '🤖');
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
                    if (sessions[remoteJid] && sessions[remoteJid].step === 'UNCONFIGURED_BLOCKED') {
                        delete sessions[remoteJid];
                    }
                } catch (payErr) {
                    console.error(`[WhatsApp - ${schoolHash}] Erro ao verificar pagamento no messages.upsert:`, payErr.message);
                }

                console.log(`[${schoolConfig.nome_fantasia || schoolHash}] Mensagem de WhatsApp (Baileys) de ${remoteJid}: "${text}"`);

                const isFirstMessage = !sessions[remoteJid];
                const messageToSend = isFirstMessage ? 'menu' : text;

                const result = await processChatMessage(remoteJid, messageToSend, schoolHash);

                if (result && result.response) {
                    sendingAutomatedFor.add(remoteJid);
                    try {
                        await queueSendMessage(schoolHash, async () => {
                            const messagesToSend = Array.isArray(result.response) ? result.response : [result.response];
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

// Inicializa o WhatsApp para todas as escolas configuradas no startup
async function startWhatsAppForActiveSchools() {
    try {
        const activeSchools = await ConfigService.getAllSchools();
        activeSchools.forEach(school => {
            const sessionPath = path.join(__dirname, '.baileys_auth', `session_${school.hash}`);
            const oldSessionPath = path.join(__dirname, '.wwebjs_auth', `session-dk_chatbot_session_${school.hash}`);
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
startWhatsAppForActiveSchools();

// API Endpoints para obter status do WhatsApp e QR Code
app.get('/api/whatsapp/status', async (req, res) => {
    const hash = req.query.i || req.query.hash;
    if (!hash) {
        return res.status(400).json({ error: 'O hash da escola é obrigatório.' });
    }

    let status = whatsappStatuses[hash] || 'DISCONNECTED';
    const qr = whatsappQrData[hash] || null;
    const client = whatsappClients[hash];
    let connectionInfo = null;

    const shouldInit = req.query.init === 'true';
    if (status === 'DISCONNECTED' && !isInitializingWhatsApp[hash] && shouldInit) {
        try {
            const schoolConfig = await ConfigService.getSchoolConfig(hash);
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
    res.json({
        status,
        qr,
        info: connectionInfo
    });
});

app.post('/api/whatsapp/disconnect', async (req, res) => {
    const { hash } = req.body;
    if (!hash) {
        return res.status(400).json({ error: 'O código da escola é obrigatório. Entre novamente pelo painel admin.' });
    }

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

    res.json({ success: true, message: 'WhatsApp desconectado com sucesso!' });
});

// Middleware para tratar erros 404 (página não encontrada)
app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api/')) {
        res.status(404).sendFile(path.join(__dirname, 'public', '404.html'));
    } else {
        res.status(404).json({ error: 'Not found' });
    }
});

// Rotina de Sincronização Diária de Pagamentos
async function runAllSchoolsPaymentSync() {
    console.log('[Payment Sync] Iniciando rotina diária de sincronização de pagamentos...');
    try {
        const schools = await ConfigService.getAllSchools();
        for (const school of schools) {
            try {
                const result = await ConfigService.syncSchoolPayment(school);
                if (result === null) {
                    console.log(`[Payment Sync] Escola ID ${school.id_atendimento} foi removida por DKAPP inativo. Limpando conexões do WhatsApp...`);
                    await destroyWhatsAppClient(school.hash);
                    try {
                        await cleanSessionFolder(school.hash);
                    } catch (cleanErr) {
                        console.warn(`[Payment Sync] Alerta ao limpar pasta da escola ${school.id_atendimento}:`, cleanErr.message);
                    }
                }
            } catch (schoolErr) {
                console.error(`[Payment Sync] Erro ao sincronizar escola ID ${school.id_atendimento}:`, schoolErr.message);
            }
        }
        console.log('[Payment Sync] Rotina diária de sincronização concluída.');
    } catch (err) {
        console.error('[Payment Sync] Erro na rotina diária de sincronização de pagamentos:', err.message);
    }
}

function scheduleNextDailySync() {
    const now = new Date();
    const nextSync = new Date(now);
    nextSync.setHours(2, 0, 0, 0);

    // Se já passou das 2h da manhã de hoje, agenda para amanhã
    if (now.getTime() >= nextSync.getTime()) {
        nextSync.setDate(nextSync.getDate() + 1);
    }

    const delay = nextSync.getTime() - now.getTime();
    console.log(`[Payment Sync] Próxima sincronização diária agendada para: ${nextSync.toString()} (em ${Math.round(delay / 1000 / 60)} minutos)`);

    setTimeout(async () => {
        try {
            await runAllSchoolsPaymentSync();
        } catch (err) {
            console.error('[Payment Sync] Erro na sincronização programada:', err.message);
        }
        scheduleNextDailySync();
    }, delay);
}

function startDailyPaymentSync() {
    // Roda uma vez no startup (5 segundos após iniciar)
    setTimeout(runAllSchoolsPaymentSync, 5000);
    // Programa as execuções diárias recorrentes para as 2h da manhã
    scheduleNextDailySync();
}
startDailyPaymentSync();

// Inicialização do servidor
app.listen(PORT, () => {
    console.log(`Servidor rodando na porta ${PORT}`);
});
