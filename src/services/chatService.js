/**
 * DKSOFT Chatbot - ChatService
 * Motor de fluxo conversacional compartilhado entre Web/Widget e WhatsApp
 */

const schoolModel = require('../models/schoolModel');
const sessionModel = require('../models/sessionModel');
const dksoftApiService = require('./dksoftApiService');
const env = require('../config/env');

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

const NO_FOOTER_STEPS = [
    'WELCOME',
    'AWAITING_IDENTIFICATION',
    'AWAITING_STUDENT_SELECTION',
    'AWAITING_UNIT_SELECTION',
    'ATENDENTE_SCHOOL_SELECTION',
    'CADASTRO_COURSE_SELECTION',
    'CADASTRO_SCHOOL_SELECTION',
    'PORTAL_SCHOOL_SELECTION'
];

const EXIT_WORDS = ['sair', 'limpar', 'novo'];
const GREETING_WORDS = ['oi', 'olá', 'ola', 'bom dia', 'boa tarde', 'boa noite', 'hey', 'hello', 'inicio', 'iniciar', 'start', 'menu', 'ajuda'];

function getOfflineMessage(emoji = '🤖') {
    const cleanEmoji = (emoji || '🤖').toString().trim() || '🤖';
    return `${cleanEmoji} Ops, estou sem conexão. Tente novamente mais tarde. Para casos urgentes, entre em contato direto com a escola.`;
}

async function isChatbotConfigured(schoolOrHash) {
    if (!schoolOrHash) return false;
    const school = typeof schoolOrHash === 'string'
        ? await schoolModel.getSchoolConfig(schoolOrHash)
        : schoolOrHash;
    if (!school) return false;

    const hashKey = school.hash || school.id_atendimento;
    const schools = hashKey ? await schoolModel.getFranchiseSchools(hashKey) : [];
    const candidateTokens = new Set();

    if (Array.isArray(schools) && schools.length > 0) {
        for (const s of schools) {
            const t = (s && s.api_token) ? String(s.api_token).trim() : '';
            if (t) candidateTokens.add(t);
        }
    } else if (school.api_token && String(school.api_token).trim() !== '') {
        candidateTokens.add(String(school.api_token).trim());
    }

    if (candidateTokens.size === 0) return false;

    const results = await Promise.all(
        Array.from(candidateTokens).map(token => dksoftApiService.verifyTokenActive(token))
    );
    return results.some(Boolean);
}

async function buildOfflineBlockedPayload(session, hashFallback = null) {
    const effectiveHash = (session && session.hash) || hashFallback;
    let emoji = '🤖';
    try {
        if (effectiveHash) {
            const cfg = await schoolModel.getSchoolConfig(effectiveHash);
            if (cfg && cfg.emoji) emoji = cfg.emoji;
        }
    } catch (err) {}

    if (session) {
        session.step = 'WELCOME';
        session.intent = null;
        session.student = null;
        session.students = [];
        delete session.targetSchoolHash;
        delete session.targetSchool;
        sessionModel.resetTransientFlow(session);
    }

    return {
        response: getOfflineMessage(emoji),
        options: [],
        isIdentified: false,
        blocked: true
    };
}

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

function normalizeCourseKey(name) {
    return (name || '')
        .toString()
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ');
}

function resolveApiToken(school, fallbackConfig = null) {
    return (
        (school && school.api_token) ||
        (fallbackConfig && fallbackConfig.api_token) ||
        env.dksoftApiToken ||
        ''
    ).toString().trim();
}

async function resolveUnitApiToken(hash, targetSchool = null, fallbackConfig = null) {
    const effectiveHash = (targetSchool && targetSchool.hash) || hash;
    if (targetSchool && (targetSchool.schoolKey || targetSchool.id !== undefined)) {
        const schools = effectiveHash ? await schoolModel.getFranchiseSchools(effectiveHash) : [];
        const matched = schools.find(s =>
            (targetSchool.schoolKey && s.schoolKey === targetSchool.schoolKey) ||
            (targetSchool.id !== undefined && String(s.id) === String(targetSchool.id))
        );
        if (!matched) {
            return '';
        }
        return (matched.api_token || '').toString().trim();
    }
    const cfg = fallbackConfig || (effectiveHash ? await schoolModel.getSchoolConfig(effectiveHash) : null);
    return resolveApiToken(null, cfg);
}

async function getAvailableOptions(hash, studentId = null) {
    if (!studentId) {
        const cached = sessionModel.getCachedOptions(hash);
        if (cached) return cached;
    }

    const config = (await schoolModel.getSchoolConfig(hash)) || {};
    const options = [];

    if (config.show_financeiro !== false) {
        options.push({ id: 'financeiro', label: 'Financeiro' });
    }
    if (config.show_boletim !== false) {
        options.push({ id: 'boletim', label: 'Boletim' });
    }
    if (config.show_validador !== false) {
        options.push({ id: 'validador', label: 'Validador de Certificado', url: null });
    }
    if (config.show_plataforma !== false) {
        options.push({ id: 'portal_aluno', label: 'Portal do Aluno', url: null });
    }
    if (!studentId && config.show_interessados !== false) {
        options.push({ id: 'cadastro', label: 'Ainda não sou aluno', url: null });
    }

    const franchiseSchools = await schoolModel.getFranchiseSchools(hash);
    const hasUnitPhone = franchiseSchools.some(s => s.atendimento_numero && s.atendimento_numero.toString().trim() !== '');
    if ((config.atendimento_numero && config.atendimento_numero.toString().trim() !== '') || hasUnitPhone) {
        options.push({ id: 'atendente', label: 'Falar com atendente', url: null });
    }

    if (!studentId) {
        sessionModel.setCachedOptions(hash, options);
    }
    return options;
}

async function getGreetingMessage(hash, studentId = null, studentName = null) {
    const config = (await schoolModel.getSchoolConfig(hash)) || {};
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
        response = isFranchise
            ? `${emoji} Olá! Seja bem-vindo à **${nomeExibicao}**\n\nComo posso te ajudar hoje?\n\n`
            : `${emoji} Olá! Seja bem-vindo à Instituição **${nomeExibicao}**\n\nComo posso te ajudar hoje?\n\n`;
    }

    options.forEach((opt, idx) => {
        response += `${idx + 1} - **${opt.label}**\n`;
    });

    response += (studentId && studentName)
        ? `\nDigite a opção desejada ou **Sair** para trocar de aluno.`
        : `\nDigite a opção desejada👇`;

    const extraButtons = [];
    if (!studentId) {
        if (config.show_validador !== false) {
            extraButtons.push({ id: 'validador', label: 'Validador de Certificado', url: null });
        }
        if (config.show_interessados !== false && config.cadastro_interessados_link) {
            extraButtons.push({ id: 'cadastro', label: 'Ainda não sou aluno', url: null });
        }
    }

    return { responseText: response, options, extraButtons };
}

async function getBlockedResponse(hash, targetSchool = null) {
    const config = (await schoolModel.getSchoolConfig(hash)) || {};
    const rawNumber = (targetSchool && targetSchool.atendimento_numero) || config.atendimento_numero || '';
    const atendimentoNumber = rawNumber ? rawNumber.toString().trim() : '';
    const atendenteOptions = [];
    let responseText = 'Entre em contato com a escola para mais informações';

    let optIndex = 1;
    if (atendimentoNumber) {
        atendenteOptions.push({ id: 'atendente', label: 'Falar com atendente', url: null });
        responseText += `\n\n${optIndex} - **Falar com atendente**`;
        optIndex++;
    }

    atendenteOptions.push({ id: 'sair', label: 'Sair', url: null });
    responseText += `\n${optIndex} - **Sair**`;
    responseText += '\n\nDigite a opção desejada👇';

    return {
        response: responseText,
        options: atendenteOptions,
        isIdentified: false
    };
}

async function buildGoodbyePayload(session, { includeStudentName = false } = {}) {
    const studentNome = includeStudentName && session.student ? session.student.nome : '';
    session.step = 'WELCOME';
    session.intent = null;
    session.students = [];
    session.student = null;
    session.justLoggedOut = true;
    delete session.targetSchoolHash;
    delete session.targetSchool;
    sessionModel.resetTransientFlow(session);

    let schoolEmoji = '🤖';
    try {
        const config = await schoolModel.getSchoolConfig(session.hash);
        if (config && config.emoji) schoolEmoji = config.emoji;
    } catch (errEmoji) {}

    const goodbyeText = studentNome
        ? `👋 Até logo **${studentNome}**, se precisar de algo é só me mandar mensagem! ${schoolEmoji}`
        : `👋 Até logo, se precisar de algo é só me mandar mensagem! ${schoolEmoji}`;

    const greeting = await getGreetingMessage(session.hash, null, null);
    return {
        response: goodbyeText,
        options: greeting.options,
        isIdentified: false
    };
}

async function buildMenuResetPayload(session, { keepStudent = false } = {}) {
    session.step = 'WELCOME';
    session.intent = null;
    if (!keepStudent) {
        session.student = null;
        delete session.targetSchoolHash;
        delete session.targetSchool;
    }
    session.students = [];
    sessionModel.resetTransientFlow(session);

    const studentId = session.student ? session.student.id : null;
    const studentNome = session.student ? session.student.nome : null;
    const greeting = await getGreetingMessage(session.hash, studentId, studentNome);

    return {
        response: greeting.responseText,
        options: greeting.options,
        isIdentified: !!session.student
    };
}

async function fetchFranchiseCoursesForCadastro(schools) {
    const courseMap = new Map();
    let failedCount = 0;
    let configuredCount = 0;
    let offlineOrAuthCount = 0;

    await Promise.all((schools || []).map(async (school) => {
        const apiToken = resolveApiToken(school);
        if (!apiToken) {
            failedCount++;
            return;
        }
        configuredCount++;
        try {
            const pacotes = await dksoftApiService.getPacotes(apiToken, { timeout: 8000 });
            for (const p of (pacotes || [])) {
                const rawName = (p && (p.nome || p.PACOTE_NOME || p.name) || '').toString().trim();
                const key = normalizeCourseKey(rawName);
                if (!key) continue;

                if (!courseMap.has(key)) {
                    courseMap.set(key, { key, name: rawName, schools: [] });
                }
                const entry = courseMap.get(key);
                const sKey = school.schoolKey || school.hash || String(school.id || school.id_atendimento_vinculado || school.nome_fantasia);
                if (!entry.schools.some(ex => (ex.schoolKey || ex.hash || String(ex.id || ex.id_atendimento_vinculado || ex.nome_fantasia)) === sKey)) {
                    entry.schools.push(school);
                }
            }
        } catch (err) {
            failedCount++;
            if (dksoftApiService.isTokenOrConnectionError(err)) {
                offlineOrAuthCount++;
            }
            console.warn(`[Interessados] Não foi possível consultar pacotes da escola [${school.nome_fantasia}]:`, err.message);
        }
    }));

    return {
        courses: Array.from(courseMap.values()),
        incompleteCourses: failedCount > 0,
        allUnitsOffline: configuredCount === 0 || offlineOrAuthCount === configuredCount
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

    const options = schools.map(s => ({
        id: `cadastro_school_${s.schoolKey || s.hash}`,
        label: s.nome_fantasia,
        url: null
    }));
    options.push({ id: 'sair', label: 'Sair', url: null });
    responseText += `\n${schools.length + 1} - **Sair**`;
    responseText += '\n\nDigite a opção desejada👇';

    return { responseText, options };
}

async function buildCadastroResultPayload(session, selectedSchool, selectedCourseName = null) {
    const schoolHash = (selectedSchool && selectedSchool.hash) || session.hash;
    const schoolConfig = await schoolModel.getSchoolConfig(schoolHash);

    session.step = 'WELCOME';
    session.student = null;
    sessionModel.resetTransientFlow(session);

    const greeting = await getGreetingMessage(session.hash);
    const rawCadastroLink = ((selectedSchool && selectedSchool.cadastro_interessados_link) || (schoolConfig && schoolConfig.cadastro_interessados_link) || '').toString().trim();
    const redirectUrl = rawCadastroLink !== '' ? formatUrl(rawCadastroLink) : null;
    const unitName = (selectedSchool && selectedSchool.nome_fantasia) || (schoolConfig && schoolConfig.nome_fantasia) || 'nossa unidade';
    const coursePart = selectedCourseName ? ` para o curso **${selectedCourseName}**` : '';

    if (redirectUrl) {
        return {
            response: `Clique no link a seguir para se cadastrar${coursePart} na unidade **${unitName}**:\n[Quero conhecer os cursos](${redirectUrl})\n\nEm breve um atendente retornará o contato 😉`,
            options: greeting.options,
            isIdentified: false,
            redirectUrl: null
        };
    }

    const atendNumber = ((selectedSchool && selectedSchool.atendimento_numero) || (schoolConfig && schoolConfig.atendimento_numero) || '').toString().trim();
    if (atendNumber) {
        const number = atendNumber.replace(/\D/g, '');
        return {
            response: `Para conhecer${coursePart || ' os cursos'} na unidade **${unitName}**, entre em contato via WhatsApp:\n[Abrir WhatsApp](https://wa.me/${number})`,
            options: greeting.options,
            isIdentified: false,
            redirectUrl: null
        };
    }

    return {
        response: `Por favor, entre em contato direto com a unidade **${unitName}** para mais informações sobre${selectedCourseName ? ` o curso **${selectedCourseName}**` : ' os cursos'}.`,
        options: greeting.options,
        isIdentified: false,
        redirectUrl: null
    };
}

async function processBoleto(hash, session, studentId, studentName) {
    try {
        const config = (await schoolModel.getSchoolConfig(hash)) || {};
        const apiToken = await resolveUnitApiToken(hash, session && session.targetSchool, config);

        if (!apiToken) {
            const missingTokenErr = new Error('Token da API DKSOFT não configurado para a unidade.');
            missingTokenErr.status = 401;
            throw missingTokenErr;
        }

        const parcelas = await dksoftApiService.getParcelasAbertas(apiToken, studentId);
        if (!parcelas || parcelas.length === 0) {
            return `Não encontrei nenhum boleto pendente cadastrado para **${studentName}**. 🎉\n\nSe precisar de algo mais, escolha outra opção ou digite **Sair**.`;
        }

        const parcelasValidas = parcelas.filter(p => {
            const sit = (p.situacao_curso || '').toString().trim().toLowerCase();
            return sit !== 'cancelado' && sit !== 'acordo cancelamento';
        });

        if (parcelasValidas.length === 0) {
            return `Não encontrei nenhum boleto pendente em aberto para **${studentName}**. 🎉\n\nSe precisar de algo mais, escolha outra opção ou digite **Sair**.`;
        }

        const showTodasParcelas = config.show_todas_parcelas !== false;
        const enviarPixCopiaCola = Boolean(config.enviar_pix_copia_cola);
        const headerText = showTodasParcelas
            ? `Aqui estão as parcelas pendentes para **${studentName}**:`
            : `Aqui está a sua próxima parcela em aberto para **${studentName}**:`;
        const messageParts = [headerText];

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
            const vencimento = formatDate(row.vencimento);
            const valor = formatCurrency(row.valor);
            const historico = row.historico ? row.historico.toString().trim() : 'Mensalidade';
            const link = row.pj_link ? row.pj_link.toString().trim() : '';
            const pixQrCode = (row.qrcode !== null && row.qrcode !== undefined)
                ? row.qrcode.toString().trim()
                : '';
            const usePixQrCode = Boolean(enviarPixCopiaCola && pixQrCode);

            let itemText = `📄 **${contrato}${pacote}**\n`;
            itemText += `${index + 1} - **${historico}**\n`;
            itemText += `   📅 Vencimento: ${vencimento}\n`;
            itemText += `   💰 Valor: ${valor}\n`;
            if (usePixQrCode) {
                itemText += `   💠 PIX Copia e Cola na mensagem abaixo 👇\n`;
            } else if (link) {
                itemText += `   🔗 [Clique aqui para abrir o boleto / pagar via PIX](${link})\n`;
            } else {
                itemText += `   📞 Entre em contato com a secretaria da escola para mais informações\n`;
            }

            messageParts.push(itemText.trim());

            if (usePixQrCode) {
                messageParts.push(pixQrCode);
            }
        });

        messageParts.push('Se precisar de algo mais, escolha outra opção ou digite **Sair**.');
        return messageParts;
    } catch (err) {
        console.error('Erro ao buscar parcelas via API:', err.message);
        if (dksoftApiService.isTokenOrConnectionError(err)) {
            throw err;
        }
        return 'Desculpe, ocorreu um erro ao consultar seus boletos. Por favor, tente novamente ou fale com a secretaria.';
    }
}

async function getStudentStatus(hash, studentId, targetSchool = null) {
    try {
        const config = await schoolModel.getSchoolConfig(hash);
        const apiToken = await resolveUnitApiToken(hash, targetSchool, config);
        if (!apiToken) {
            return { status: '', offline: true };
        }
        const aluno = await dksoftApiService.getAlunoPorId(apiToken, studentId);
        if (aluno && aluno.situacao) {
            return { status: aluno.situacao.trim(), offline: false };
        }
    } catch (err) {
        console.error('Erro ao verificar status do aluno via API:', err.message);
        if (dksoftApiService.isTokenOrConnectionError(err)) {
            return { status: '', offline: true };
        }
    }
    return { status: '', offline: false };
}

async function showBoletimForCourse(targetHash, session, selectedCourse) {
    try {
        const config = (await schoolModel.getSchoolConfig(targetHash)) || {};
        const apiToken = await resolveUnitApiToken(targetHash, session && session.targetSchool, config);
        if (!apiToken) {
            const missingErr = new Error('Token não configurado para a unidade.');
            missingErr.status = 401;
            throw missingErr;
        }
        const todasProvas = await dksoftApiService.getProvasAluno(apiToken, session.student.id);

        const matriculaStr = selectedCourse.dataMatricula ? ` | Matrícula: ${formatDate(selectedCourse.dataMatricula)}` : '';
        let responseText = `📖 **Curso:** ${selectedCourse.nome}\n`;
        responseText += `📄 Contrato: ${selectedCourse.contrato}${matriculaStr}\n\n`;

        const provasCurso = (todasProvas || []).filter(p => String(p.id_aluno_curso) === String(selectedCourse.id));
        if (provasCurso.length === 0) {
            responseText += 'Nenhuma nota de avaliação registrada para este curso. 📖';
        } else {
            responseText += '📝 **Notas das Avaliações:**\n';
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

        responseText += '\n\nSe precisar de algo mais, escolha outra opção ou digite **Sair**.';

        return {
            response: responseText,
            options: greeting.options,
            isIdentified: true
        };
    } catch (err) {
        console.error('Erro ao buscar notas do boletim via API:', err.message);
        const greetingHash = (session && session.hash) || targetHash;
        if (dksoftApiService.isTokenOrConnectionError(err)) {
            if (!(await isChatbotConfigured(greetingHash))) {
                return await buildOfflineBlockedPayload(session, greetingHash);
            }
            return await buildMenuResetPayload(session, { keepStudent: false });
        }
        session.step = 'WELCOME';
        const greeting = await getGreetingMessage(greetingHash, session.student.id, session.student.nome);
        return {
            response: 'Ocorreu um erro ao consultar seu boletim. Por favor, tente novamente ou fale com a secretaria.',
            options: greeting.options,
            isIdentified: true
        };
    }
}

async function handleBoletimCourseSelection(hash, session) {
    try {
        const config = (await schoolModel.getSchoolConfig(hash)) || {};
        const apiToken = await resolveUnitApiToken(hash, session && session.targetSchool, config);
        const greetingHash = (session && session.hash) || hash;

        if (!apiToken) {
            if (!(await isChatbotConfigured(greetingHash))) {
                return await buildOfflineBlockedPayload(session, greetingHash);
            }
            return await buildMenuResetPayload(session, { keepStudent: false });
        }

        const cursos = await dksoftApiService.getCursosAluno(apiToken, session.student.id);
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

        if (session.courses.length === 1) {
            return await showBoletimForCourse(hash, session, session.courses[0]);
        }

        session.step = 'AWAITING_COURSE_SELECTION';

        let courseListText = 'Para consultar seu Boletim, por favor selecione o curso correspondente:\n\n';
        session.courses.forEach((c, idx) => {
            courseListText += `${idx + 1} - **${c.contrato} - ${c.nome}** (Situação: ${c.situacao})\n`;
        });
        courseListText += '\nDigite apenas o número correspondente.';

        const courseOptions = session.courses.map(c => ({
            id: `course_${c.id}`,
            label: `${c.contrato} - ${c.nome}`
        }));

        return {
            response: courseListText,
            options: courseOptions,
            isIdentified: true
        };
    } catch (err) {
        console.error('Erro ao buscar cursos do aluno para boletim via API:', err.message);
        const greetingHash = (session && session.hash) || hash;
        if (dksoftApiService.isTokenOrConnectionError(err)) {
            if (!(await isChatbotConfigured(greetingHash))) {
                return await buildOfflineBlockedPayload(session, greetingHash);
            }
            return await buildMenuResetPayload(session, { keepStudent: false });
        }
        session.step = 'WELCOME';
        const greeting = await getGreetingMessage(greetingHash, session.student.id, session.student.nome);
        return {
            response: 'Ocorreu um erro ao buscar seus cursos. Por favor, tente novamente ou fale com a secretaria.',
            options: greeting.options,
            isIdentified: true
        };
    }
}

async function handleRedirectStep(session, cleanText) {
    const hasAtendente = session.availableOptions && session.availableOptions.some(opt => opt.id === 'atendente');
    const indexSair = hasAtendente ? '2' : '1';

    if (hasAtendente && (cleanText === '1' || cleanText.includes('atendente') || cleanText.includes('atendimento') || cleanText.includes('falar') || cleanText.includes('suporte'))) {
        const config = (await schoolModel.getSchoolConfig(session.hash)) || {};
        const rawNum = (session.targetSchool && session.targetSchool.atendimento_numero) || config.atendimento_numero || '';
        const number = rawNum ? rawNum.replace(/\D/g, '') : '';
        const responseText = number
            ? `Clique nesse link para falar com um atendente da escola via whatsapp: [Abrir WhatsApp](https://wa.me/${number})`
            : 'Desculpe, o número de atendimento não está configurado.';

        session.step = 'WELCOME';
        session.student = null;
        delete session.targetSchool;
        const greeting = await getGreetingMessage(session.hash, null, null);
        return {
            response: responseText,
            options: greeting.options,
            isIdentified: false
        };
    }

    if (cleanText === indexSair || EXIT_WORDS.includes(cleanText)) {
        return await buildGoodbyePayload(session);
    }

    if (cleanText === 'menu') {
        return await buildMenuResetPayload(session, { keepStudent: false });
    }

    session.step = 'WELCOME';
    session.student = null;
    return null;
}

function findSelectedSchoolInList(schools, text, cleanText) {
    const choice = parseInt(text, 10);
    if (!isNaN(choice) && choice >= 1 && choice <= schools.length) {
        return schools[choice - 1];
    }
    const cleanTextLower = cleanText.trim();
    return schools.find(s => {
        const nameLower = s.nome_fantasia.toLowerCase();
        return cleanTextLower.includes(nameLower) || nameLower.includes(cleanTextLower);
    }) || null;
}

async function resolveIdentifiedStudentOutcome(session, row, targetHash) {
    if (row.situacao === 'B') {
        const blocked = await getBlockedResponse(targetHash, session.targetSchool);
        session.student = null;
        session.step = 'BLOCKED_REDIRECT';
        session.availableOptions = blocked.options;
        return blocked;
    }

    session.student = {
        id: row.id_aluno,
        nome: row.nome,
        email: row.email || '',
        dataNascimento: row.data_nascimento || null,
        matricula: row.matricula || '',
        situacao: row.situacao
    };

    if (session.intent === 'boletim') {
        return await handleBoletimCourseSelection(targetHash, session);
    }

    session.step = 'WELCOME';
    let responseText = '';
    if (session.intent === 'boleto') {
        try {
            responseText = await processBoleto(targetHash, session, session.student.id, session.student.nome);
        } catch (err) {
            if (dksoftApiService.isTokenOrConnectionError(err)) {
                if (!(await isChatbotConfigured(session.hash))) {
                    return await buildOfflineBlockedPayload(session, targetHash);
                }
                return await buildMenuResetPayload(session, { keepStudent: false });
            }
            throw err;
        }
    }

    const greeting = await getGreetingMessage(session.hash, session.student.id, session.student.nome);
    return {
        response: responseText,
        options: greeting.options,
        isIdentified: true
    };
}

function buildStudentListPayload(session, matches, unitScoped = false) {
    session.students = matches.map(row => ({
        id: row.id_aluno,
        nome: row.nome,
        email: row.email || '',
        dataNascimento: row.data_nascimento || null,
        matricula: row.matricula || '',
        situacao: row.situacao
    }));
    session.step = 'AWAITING_STUDENT_SELECTION';

    let listResponse = unitScoped
        ? 'Encontrei mais de um aluno associado a esses dados nessa unidade. Por favor, escolha qual aluno você deseja consultar digitando o número correspondente:\n\n'
        : 'Encontrei mais de um aluno associado a esses dados. Por favor, escolha qual aluno você deseja consultar digitando o número correspondente:\n\n';
    session.students.forEach((s, idx) => {
        listResponse += `${idx + 1} - **${s.nome}**\n`;
    });
    listResponse += '\nDigite apenas o número da opção (ex: "1" ou "2").';

    const studentOptions = session.students.map(s => ({
        id: `student_${s.id}`,
        label: s.nome
    }));

    return {
        response: listResponse,
        options: studentOptions,
        isIdentified: false
    };
}

function matchesRestrictedDemoStudent(aluno, rawInput) {
    if (!aluno || !rawInput) return false;
    const trimmed = String(rawInput).trim();
    if (!trimmed) return false;

    const digits = trimmed.replace(/\D/g, '');
    const lower = trimmed.toLowerCase();

    if (trimmed.includes('@')) {
        const emails = [aluno.email, aluno.responsavel && aluno.responsavel.email]
            .filter(Boolean)
            .map(e => String(e).trim().toLowerCase());
        return emails.includes(lower);
    }

    if (digits.length === 11 || digits.length === 10) {
        const cpfDigits = String(aluno.cpf || '').replace(/\D/g, '');
        if (digits.length === 11 && cpfDigits && cpfDigits === digits) {
            return true;
        }
        const phones = [
            aluno.celular,
            aluno.telefone,
            aluno.telefone_contato,
            aluno.responsavel && aluno.responsavel.celular,
            aluno.responsavel && aluno.responsavel.telefone,
            aluno.responsavel && aluno.responsavel.zap
        ]
            .filter(Boolean)
            .map(p => String(p).replace(/\D/g, ''));
        return phones.some(p => p && (p === digits || p.endsWith(digits) || digits.endsWith(p)));
    }

    const idStr = String(aluno.id_aluno || '').trim().toLowerCase();
    return Boolean(/^\d+$/.test(trimmed) && idStr && lower === idStr);
}

async function handleWelcomeStep(session, cleanText) {
    const targetHash = session.targetSchoolHash || session.hash;
    const options = await getAvailableOptions(targetHash, session.student ? session.student.id : null);
    session.availableOptions = options;

    let selectedOption = null;
    const choiceIdx = parseInt(cleanText, 10) - 1;
    if (!isNaN(choiceIdx) && choiceIdx >= 0 && choiceIdx < options.length) {
        selectedOption = options[choiceIdx];
    }

    if (!selectedOption) {
        selectedOption = options.find(opt => {
            if (opt.id === 'financeiro') {
                return cleanText.includes('financeiro') || cleanText.includes('boleto') || cleanText.includes('parcela') || cleanText.includes('mensalidade') || cleanText.includes('carnê') || cleanText.includes('carne') || cleanText.includes('pix');
            }
            if (opt.id === 'boletim') {
                return cleanText.includes('boletim') || cleanText.includes('nota') || cleanText.includes('notas') || cleanText.includes('prova') || cleanText.includes('grade');
            }
            if (opt.id === 'validador') {
                return cleanText.includes('validador') || cleanText.includes('validação') || cleanText.includes('validacao') || cleanText.includes('certificado') || cleanText.includes('comprovação') || cleanText.includes('comprovacao');
            }
            if (opt.id === 'portal_aluno') {
                return cleanText.includes('portal') || cleanText.includes('plataforma') || cleanText.includes('aluno online') || cleanText.includes('dkescolar');
            }
            if (opt.id === 'atendente') {
                return cleanText.includes('atendente') || cleanText.includes('atendimento') || cleanText.includes('falar') || cleanText.includes('suporte') || cleanText.includes('secretaria') || cleanText.includes('secretária');
            }
            if (opt.id === 'cadastro') {
                return cleanText.includes('cadastro') || cleanText.includes('interessado') || cleanText.includes('matrícula') || cleanText.includes('matricula') || cleanText.includes('inscrição') || cleanText.includes('inscricao') || cleanText.includes('atendente') || cleanText.includes('secretaria') || cleanText.includes('secretária') || cleanText.includes('suporte');
            }
            return false;
        });
    }

    if (!selectedOption) {
        const greeting = await getGreetingMessage(session.hash, session.student ? session.student.id : null, session.student ? session.student.nome : null);
        const isGreeting = GREETING_WORDS.includes(cleanText);
        const responseText = (session.justLoggedOut || isGreeting)
            ? greeting.responseText
            : `Desculpe, não entendi o que você quis dizer. 🤔\n\n${greeting.responseText}`;
        session.justLoggedOut = false;

        return {
            response: responseText,
            options: greeting.options,
            isIdentified: !!session.student
        };
    }

    session.justLoggedOut = false;

    if (selectedOption.id === 'financeiro') {
        session.intent = 'boleto';
        if (session.student) {
            try {
                const responseText = await processBoleto(targetHash, session, session.student.id, session.student.nome);
                const greeting = await getGreetingMessage(targetHash, session.student.id, session.student.nome);
                return { response: responseText, options: greeting.options, isIdentified: true };
            } catch (err) {
                if (dksoftApiService.isTokenOrConnectionError(err)) {
                    if (!(await isChatbotConfigured(session.hash))) {
                        return await buildOfflineBlockedPayload(session, targetHash);
                    }
                    return await buildMenuResetPayload(session, { keepStudent: false });
                }
                throw err;
            }
        }
        session.step = 'AWAITING_IDENTIFICATION';
        return {
            response: 'Ótimo! Vou consultar seus boletos. Por favor digite o **CPF do aluno** ou o **E-mail** para começar.',
            options: [],
            isIdentified: false
        };
    }

    if (selectedOption.id === 'boletim') {
        session.intent = 'boletim';
        if (session.student) {
            return await handleBoletimCourseSelection(targetHash, session);
        }
        session.step = 'AWAITING_IDENTIFICATION';
        return {
            response: 'Ótimo! Vou consultar seu boletim. Para começar, por favor digite o **CPF do aluno** ou o **E-mail**.',
            options: [],
            isIdentified: false
        };
    }

    if (selectedOption.id === 'validador') {
        const link = formatUrl(schoolModel.DEFAULT_VALIDADOR_CERTIFICADO_LINK);
        const greeting = await getGreetingMessage(session.hash, session.student ? session.student.id : null, session.student ? session.student.nome : null);
        return {
            response: `Clique no link a seguir para validar seu certificado:\n[Validador de certificado](${link})`,
            options: greeting.options,
            isIdentified: !!session.student,
            redirectUrl: null
        };
    }

    if (selectedOption.id === 'portal_aluno') {
        const config = (await schoolModel.getSchoolConfig(session.hash)) || {};
        const greeting = await getGreetingMessage(session.hash, session.student ? session.student.id : null, session.student ? session.student.nome : null);
        const schools = await schoolModel.getFranchiseSchools(session.hash);

        if (session.targetSchool && (session.targetSchool.schoolKey || session.targetSchool.id_atendimento_vinculado)) {
            const matchedUnit = schools.find(s =>
                (session.targetSchool.schoolKey && s.schoolKey === session.targetSchool.schoolKey) ||
                (session.targetSchool.id_atendimento_vinculado && s.id_atendimento_vinculado === session.targetSchool.id_atendimento_vinculado)
            );
            const unitLink = (matchedUnit && matchedUnit.portal_aluno_link) || (session.targetSchool.portal_aluno_link) || config.portal_aluno_link;
            const unitName = (matchedUnit && matchedUnit.nome_fantasia) || session.targetSchool.nome_fantasia || config.nome_fantasia;
            return {
                response: `Clique no link a seguir para acessar o Portal do Aluno da unidade **${unitName}**:\n[Acessar Portal do Aluno](${formatUrl(unitLink)})`,
                options: greeting.options,
                isIdentified: !!session.student,
                redirectUrl: null
            };
        }

        if (schools && schools.length > 1) {
            session.step = 'PORTAL_SCHOOL_SELECTION';
            session.franchiseSchools = schools;
            const schoolOptions = schools.map((s, idx) => ({
                id: `portal_school_${idx + 1}`,
                label: `${idx + 1}. ${s.nome_fantasia || `Unidade ${idx + 1}`}`,
                url: null
            }));
            const promptText = `Por favor, selecione para qual unidade você deseja acessar o **Portal do Aluno**:\n\n` +
                schools.map((s, idx) => `**${idx + 1}** - ${s.nome_fantasia}`).join('\n');
            return {
                response: promptText,
                options: schoolOptions,
                isIdentified: !!session.student,
                redirectUrl: null
            };
        }

        const singleSchool = schools && schools.length === 1 ? schools[0] : null;
        const portalLink = (singleSchool && singleSchool.portal_aluno_link) || config.portal_aluno_link || '';
        return {
            response: `Clique no link a seguir para acessar o Portal do Aluno:\n[Acessar Portal do Aluno](${formatUrl(portalLink)})`,
            options: greeting.options,
            isIdentified: !!session.student,
            redirectUrl: null
        };
    }

    if (selectedOption.id === 'cadastro') {
        const config = (await schoolModel.getSchoolConfig(session.hash)) || {};
        const greeting = await getGreetingMessage(session.hash, session.student ? session.student.id : null, session.student ? session.student.nome : null);
        const schools = await schoolModel.getFranchiseSchools(session.hash);

        if (schools && schools.length > 1) {
            const { courses, incompleteCourses, allUnitsOffline } = await fetchFranchiseCoursesForCadastro(schools);
            if (allUnitsOffline) {
                return await buildOfflineBlockedPayload(session);
            }
            if (courses.length > 0) {
                session.step = 'CADASTRO_COURSE_SELECTION';
                session.cadastroCourses = courses;
                session.allCadastroSchools = schools;
                session.cadastroIncompleteCourses = incompleteCourses;

                const coursePrompt = buildCadastroCoursePrompt(courses, incompleteCourses);
                session.availableOptions = coursePrompt.options;
                return {
                    response: coursePrompt.responseText,
                    options: coursePrompt.options,
                    isIdentified: false,
                    redirectUrl: null
                };
            }

            session.step = 'CADASTRO_SCHOOL_SELECTION';
            session.franchiseSchools = schools;
            delete session.selectedCadastroCourse;

            const schoolPrompt = buildCadastroSchoolPrompt(schools);
            session.availableOptions = schoolPrompt.options;
            return {
                response: schoolPrompt.responseText,
                options: schoolPrompt.options,
                isIdentified: false,
                redirectUrl: null
            };
        }

        const singleSchool = schools && schools.length === 1 ? schools[0] : null;
        const rawCadastroLink = (singleSchool && singleSchool.cadastro_interessados_link) || config.cadastro_interessados_link || '';
        const redirectUrl = rawCadastroLink.toString().trim() !== '' ? formatUrl(rawCadastroLink.toString()) : null;

        if (redirectUrl) {
            return {
                response: `Clique no link a seguir para se cadastrar:\n[Quero conhecer os cursos](${redirectUrl})\n\nEm breve um atendente retornará o contato 😉`,
                options: greeting.options,
                isIdentified: !!session.student,
                redirectUrl: null
            };
        }

        const atendimentoNumber = ((singleSchool && singleSchool.atendimento_numero) || config.atendimento_numero || '').toString().trim();
        const cadastroOptions = [];
        let responseText = 'Fale com um atendente da escola para realizar seu cadastro.';
        let optIndex = 1;
        if (atendimentoNumber) {
            cadastroOptions.push({ id: 'atendente', label: 'Falar com atendente', url: null });
            responseText += `\n\n${optIndex} - **Falar com atendente**`;
            optIndex++;
        }
        cadastroOptions.push({ id: 'sair', label: 'Sair', url: null });
        responseText += `\n${optIndex} - **Sair**`;
        responseText += '\n\nDigite a opção desejada👇';

        session.step = 'CADASTRO_REDIRECT';
        session.availableOptions = cadastroOptions;
        return {
            response: responseText,
            options: cadastroOptions,
            isIdentified: false,
            redirectUrl: null
        };
    }

    if (selectedOption.id === 'atendente') {
        const config = (await schoolModel.getSchoolConfig(session.hash)) || {};
        const greeting = await getGreetingMessage(session.hash, session.student ? session.student.id : null, session.student ? session.student.nome : null);

        if (session.targetSchool && session.targetSchool.atendimento_numero) {
            const number = session.targetSchool.atendimento_numero.replace(/\D/g, '');
            const responseText = number
                ? `Clique nesse link para falar com um atendente da unidade **${session.targetSchool.nome_fantasia}** via whatsapp:\n[Abrir WhatsApp](https://wa.me/${number})`
                : 'Desculpe, o número de atendimento não está configurado.';
            return { response: responseText, options: greeting.options, isIdentified: !!session.student };
        }

        const schools = await schoolModel.getFranchiseSchools(session.hash);
        const schoolsWithPhone = (schools || []).filter(s => s.atendimento_numero && s.atendimento_numero.replace(/\D/g, '') !== '');

        if (schoolsWithPhone.length > 1) {
            session.step = 'ATENDENTE_SCHOOL_SELECTION';
            session.atendenteSchools = schoolsWithPhone;

            let responseText = 'Selecione a unidade que deseja falar com um atendente:\n\n';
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
            responseText += '\n\nDigite a opção desejada👇';
            session.availableOptions = schoolOptions;

            return { response: responseText, options: schoolOptions, isIdentified: !!session.student };
        }

        const rawNumber = (schoolsWithPhone.length === 1 ? schoolsWithPhone[0].atendimento_numero : config.atendimento_numero) || '';
        const number = rawNumber ? rawNumber.replace(/\D/g, '') : '';
        const responseText = number
            ? `Clique nesse link para falar com um atendente da escola via whatsapp:\n[Abrir WhatsApp](https://wa.me/${number})`
            : 'Desculpe, o número de atendimento não está configurado.';
        return { response: responseText, options: greeting.options, isIdentified: !!session.student };
    }

    return null;
}

function finalizeResponsePayload(data, step, isWhatsApp) {
    if (!data || data.blocked) return data;
    const isNoFooterStep = NO_FOOTER_STEPS.includes(step);

    if (Array.isArray(data.response)) {
        const parts = data.response.filter(part => typeof part === 'string' && part.trim() !== '');
        if (isWhatsApp) {
            if (!isNoFooterStep && parts[0] && !/\bmenu\b/i.test(parts[0])) {
                parts[0] = `${parts[0].trim()}\n\n💡 *Digite "menu" a qualquer momento para voltar ao menu principal.*`;
            }
            data.response = parts;
        } else {
            if (!isNoFooterStep && parts.length > 0 && !/\bmenu\b/i.test(parts[parts.length - 1])) {
                parts[parts.length - 1] = `${parts[parts.length - 1].trim()}\n\n💡 *Digite "menu" a qualquer momento para voltar ao menu principal.*`;
            }
            data.messages = parts;
            data.response = parts.join('\n\n');
        }
        return data;
    }

    if (typeof data.response === 'string' && data.response.trim()) {
        if (!isNoFooterStep && !/\bmenu\b/i.test(data.response)) {
            data.response = `${data.response.trim()}\n\n💡 *Digite "menu" a qualquer momento para voltar ao menu principal.*`;
        }
    }

    return data;
}

async function processIncomingMessage(sessionId, message, hash, { isWhatsApp = false } = {}) {
    if (!sessionId || typeof message !== 'string') {
        return { statusCode: 400, payload: { error: 'Parâmetros inválidos.' } };
    }

    const effectiveHash = (!isWhatsApp && !hash && env.demoApiToken)
        ? schoolModel.DEMO_SCHOOL_HASH
        : hash;

    const existingSession = sessionModel.getSession(sessionId);
    if (existingSession && existingSession.isProcessing) {
        let retries = 0;
        while (sessionModel.getSession(sessionId) && sessionModel.getSession(sessionId).isProcessing && retries < 6) {
            await delay(500);
            retries++;
        }
        if (sessionModel.getSession(sessionId)) {
            sessionModel.getSession(sessionId).isProcessing = false;
        }
    }

    const session = sessionModel.getOrCreateSession(sessionId, effectiveHash);
    session.isProcessing = true;
    session.processingStartedAt = Date.now();

    try {
        if (!effectiveHash) {
            return {
                statusCode: 200,
                payload: {
                    response: getOfflineMessage('🤖'),
                    options: [],
                    isIdentified: false,
                    blocked: true
                }
            };
        }

        try {
            const school = await schoolModel.getSchoolConfig(effectiveHash, { allowNumericId: isWhatsApp });
            const configured = await isChatbotConfigured(school);
            if (!school || !configured) {
                return {
                    statusCode: 200,
                    payload: {
                        response: getOfflineMessage((school && school.emoji) || '🤖'),
                        options: [],
                        isIdentified: false,
                        blocked: true
                    }
                };
            }
        } catch (err) {
            console.error('Erro ao verificar configuração no ChatService:', err.message);
        }

        if (effectiveHash && session.hash !== effectiveHash) {
            session.hash = effectiveHash;
            session.student = null;
            session.students = [];
            session.step = 'WELCOME';
            session.intent = null;
            delete session.targetSchoolHash;
            delete session.targetSchool;
            sessionModel.resetTransientFlow(session);
        }

        const text = message.trim();
        const cleanText = text.toLowerCase();

        let payload = null;

        if (cleanText === 'menu') {
            payload = await buildMenuResetPayload(session, { keepStudent: true });
        } else if (EXIT_WORDS.includes(cleanText)) {
            payload = await buildGoodbyePayload(session, { includeStudentName: true });
        } else if (session.step === 'BLOCKED_REDIRECT' || session.step === 'CADASTRO_REDIRECT') {
            payload = await handleRedirectStep(session, cleanText);
        } else if (session.step === 'CADASTRO_COURSE_SELECTION') {
            const courses = session.cadastroCourses || [];
            const hasFallbackAllOption = Boolean(session.cadastroIncompleteCourses && session.allCadastroSchools && session.allCadastroSchools.length > 0);
            const totalSelectable = courses.length + (hasFallbackAllOption ? 1 : 0);
            const indexOther = hasFallbackAllOption ? String(courses.length + 1) : null;
            const indexSair = String(totalSelectable + 1);
            const choice = parseInt(text, 10);

            if (hasFallbackAllOption && (String(choice) === indexOther || cleanText.includes('outro') || cleanText.includes('todas'))) {
                const allSchools = session.allCadastroSchools || [];
                session.step = 'CADASTRO_SCHOOL_SELECTION';
                session.franchiseSchools = allSchools;
                delete session.selectedCadastroCourse;
                delete session.cadastroCourses;
                delete session.cadastroIncompleteCourses;

                const schoolPrompt = buildCadastroSchoolPrompt(allSchools);
                session.availableOptions = schoolPrompt.options;
                payload = {
                    response: schoolPrompt.responseText,
                    options: schoolPrompt.options,
                    isIdentified: false,
                    redirectUrl: null
                };
            } else {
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
                        payload = await buildCadastroResultPayload(session, matchingSchools[0], selectedCourse.name);
                    } else if (matchingSchools.length > 1) {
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
                        payload = {
                            response: schoolPrompt.responseText,
                            options: schoolPrompt.options,
                            isIdentified: false,
                            redirectUrl: null
                        };
                    }
                }

                if (!payload) {
                    if (cleanText === indexSair || EXIT_WORDS.includes(cleanText)) {
                        payload = await buildGoodbyePayload(session);
                    } else {
                        const retryPrompt = buildCadastroCoursePrompt(
                            courses,
                            hasFallbackAllOption,
                            'Opção inválida. Selecione o curso que você tem interesse em conhecer:\n\n'
                        );
                        session.availableOptions = retryPrompt.options;
                        payload = {
                            response: retryPrompt.responseText,
                            options: retryPrompt.options,
                            isIdentified: false,
                            redirectUrl: null
                        };
                    }
                }
            }
        } else if (session.step === 'CADASTRO_SCHOOL_SELECTION') {
            const schools = session.franchiseSchools || [];
            const indexSair = String(schools.length + 1);
            const selectedSchool = findSelectedSchoolInList(schools, text, cleanText);

            if (selectedSchool) {
                payload = await buildCadastroResultPayload(session, selectedSchool, session.selectedCadastroCourse || null);
            } else if (cleanText === indexSair || EXIT_WORDS.includes(cleanText)) {
                payload = await buildGoodbyePayload(session);
            } else {
                const retryPrompt = buildCadastroSchoolPrompt(
                    schools,
                    'Opção inválida. Selecione a escola que deseja conhecer os cursos:\n\n'
                );
                session.availableOptions = retryPrompt.options;
                payload = {
                    response: retryPrompt.responseText,
                    options: retryPrompt.options,
                    isIdentified: false,
                    redirectUrl: null
                };
            }
        } else if (session.step === 'ATENDENTE_SCHOOL_SELECTION') {
            const schools = session.atendenteSchools || [];
            const indexSair = String(schools.length + 1);
            const selectedSchool = findSelectedSchoolInList(schools, text, cleanText);

            if (selectedSchool) {
                session.step = 'WELCOME';
                delete session.atendenteSchools;
                delete session.availableOptions;

                const greeting = await getGreetingMessage(session.hash, session.student ? session.student.id : null, session.student ? session.student.nome : null);
                const number = selectedSchool.atendimento_numero ? selectedSchool.atendimento_numero.replace(/\D/g, '') : '';
                const responseText = number
                    ? `Clique nesse link para falar com um atendente da unidade **${selectedSchool.nome_fantasia}** via whatsapp:\n[Abrir WhatsApp](https://wa.me/${number})`
                    : 'Desculpe, o número de atendimento desta unidade não está configurado.';

                payload = {
                    response: responseText,
                    options: greeting.options,
                    isIdentified: !!session.student
                };
            } else if (cleanText === indexSair || EXIT_WORDS.includes(cleanText)) {
                payload = await buildGoodbyePayload(session);
            } else {
                let responseText = 'Opção inválida. Selecione a unidade para falar com um atendente:\n\n';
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
                responseText += '\n\nDigite a opção desejada👇';

                payload = {
                    response: responseText,
                    options: schoolOptions,
                    isIdentified: !!session.student
                };
            }
        } else if (session.step === 'PORTAL_SCHOOL_SELECTION') {
            const schools = session.franchiseSchools || [];
            const indexSair = String(schools.length + 1);
            const selectedSchool = findSelectedSchoolInList(schools, text, cleanText);

            if (selectedSchool) {
                session.step = 'WELCOME';
                delete session.franchiseSchools;
                delete session.availableOptions;

                const greeting = await getGreetingMessage(session.hash, session.student ? session.student.id : null, session.student ? session.student.nome : null);
                const portalLink = (selectedSchool && selectedSchool.portal_aluno_link) || schoolModel.buildDefaultPortalAlunoLink(selectedSchool.id_atendimento_vinculado);
                const responseText = portalLink
                    ? `Clique no link a seguir para acessar o Portal do Aluno da unidade **${selectedSchool.nome_fantasia}**:\n[Acessar Portal do Aluno](${formatUrl(portalLink)})`
                    : 'Desculpe, o link do Portal do Aluno desta unidade não está configurado.';

                payload = {
                    response: responseText,
                    options: greeting.options,
                    isIdentified: !!session.student,
                    redirectUrl: null
                };
            } else if (cleanText === indexSair || EXIT_WORDS.includes(cleanText)) {
                payload = await buildGoodbyePayload(session);
            } else {
                let responseText = 'Opção inválida. Selecione para qual unidade você deseja acessar o **Portal do Aluno**:\n\n';
                schools.forEach((s, idx) => {
                    responseText += `**${idx + 1}** - ${s.nome_fantasia}\n`;
                });
                const schoolOptions = schools.map((s, idx) => ({
                    id: `portal_school_${idx + 1}`,
                    label: `${idx + 1}. ${s.nome_fantasia || `Unidade ${idx + 1}`}`,
                    url: null
                }));
                schoolOptions.push({ id: 'sair', label: 'Sair', url: null });
                responseText += `\n**${schools.length + 1}** - Sair`;

                payload = {
                    response: responseText,
                    options: schoolOptions,
                    isIdentified: !!session.student,
                    redirectUrl: null
                };
            }
        }

        if (!payload && session.student) {
            const targetHash = session.targetSchoolHash || session.hash;
            const statusCheck = await getStudentStatus(targetHash, session.student.id, session.targetSchool);
            if (statusCheck.offline) {
                if (!(await isChatbotConfigured(session.hash))) {
                    payload = await buildOfflineBlockedPayload(session, targetHash);
                } else {
                    session.student = null;
                    delete session.targetSchoolHash;
                    delete session.targetSchool;
                }
            } else if (statusCheck.status === 'B') {
                const blocked = await getBlockedResponse(targetHash, session.targetSchool);
                session.student = null;
                session.step = 'BLOCKED_REDIRECT';
                session.availableOptions = blocked.options;
                payload = blocked;
            } else if (statusCheck.status === 'I') {
                session.student = null;
                session.step = 'WELCOME';
                delete session.targetSchoolHash;
                delete session.targetSchool;
                payload = {
                    response: 'Não localizei o cadastro',
                    options: [],
                    isIdentified: false
                };
            }
        }

        if (!payload) {
            if (session.step === 'WELCOME') {
                payload = await handleWelcomeStep(session, cleanText);
            } else if (session.step === 'AWAITING_IDENTIFICATION') {
                try {
                    const mainSchool = await schoolModel.getSchoolConfig(session.hash);
                    const isRestrictedDemo = Boolean(mainSchool && mainSchool.is_demo);
                    const allowedDemoStudentId = (isRestrictedDemo && mainSchool.allowed_student_id)
                        ? String(mainSchool.allowed_student_id).trim()
                        : null;

                    const schoolsToSearch = await schoolModel.getFranchiseSchools(session.hash);
                    let configuredUnitsCount = 0;
                    let offlineUnitsCount = 0;

                    const allResultsNested = await Promise.all(schoolsToSearch.map(async (school) => {
                        const apiToken = resolveApiToken(school);
                        if (!apiToken) {
                            console.warn(`[Identificação] Escola [${school.nome_fantasia}] sem Token da API DKSOFT cadastrado.`);
                            return [];
                        }
                        configuredUnitsCount++;
                        if (isRestrictedDemo && !allowedDemoStudentId) {
                            return [];
                        }
                        try {
                            let alunos = [];
                            if (isRestrictedDemo) {
                                const demoAluno = await dksoftApiService.getAlunoPorId(apiToken, allowedDemoStudentId);
                                if (demoAluno && String(demoAluno.id_aluno) === allowedDemoStudentId && matchesRestrictedDemoStudent(demoAluno, text)) {
                                    alunos = [{
                                        id_aluno: demoAluno.id_aluno,
                                        matricula: demoAluno.matricula ? String(demoAluno.matricula).trim() : '',
                                        nome: demoAluno.nome ? demoAluno.nome.trim() : 'Aluno',
                                        cpf: demoAluno.cpf ? String(demoAluno.cpf).trim() : '',
                                        email: demoAluno.email ? demoAluno.email.trim() : '',
                                        situacao: demoAluno.situacao ? demoAluno.situacao.trim() : 'A',
                                        data_nascimento: demoAluno.data_nascimento || null,
                                        celular: demoAluno.celular || demoAluno.telefone || null,
                                        responsavel: demoAluno.responsavel || null
                                    }];
                                }
                            } else {
                                alunos = await dksoftApiService.buscarAlunosIdentificacao(apiToken, text);
                            }
                            return alunos.map(aluno => ({
                                ...aluno,
                                schoolId: school.id,
                                schoolKey: school.schoolKey || school.hash,
                                schoolHash: school.hash,
                                schoolName: school.nome_fantasia,
                                atendimentoNumero: school.atendimento_numero || '',
                                cadastroLink: school.cadastro_interessados_link || ''
                            }));
                        } catch (err) {
                            if (dksoftApiService.isTokenOrConnectionError(err)) {
                                offlineUnitsCount++;
                            }
                            console.error(`Erro ao consultar API DKSoft da escola ${school.nome_fantasia}:`, err.message);
                            return [];
                        }
                    }));

                    if (configuredUnitsCount === 0 || offlineUnitsCount === configuredUnitsCount) {
                        payload = await buildOfflineBlockedPayload(session);
                    } else {
                        const allResults = allResultsNested.flat();
                        const activeOrBlocked = allResults.filter(row => row.situacao !== 'I');

                        if (allResults.length > 0 && activeOrBlocked.length === 0) {
                            payload = { response: 'Não localizei o cadastro ativo', options: [], isIdentified: false };
                        } else if (activeOrBlocked.length === 0) {
                            payload = {
                                response: 'Hmmmm 🤔 \n\n Não encontrei nenhum aluno cadastrado com esse CPF, E-mail ou Telefone. 🔍\n\nPor favor, digite os dados novamente ou digite **Sair** para voltar ao início.',
                                options: [],
                                isIdentified: false
                            };
                        } else {
                            const uniqueSchoolKeys = [...new Set(activeOrBlocked.map(row => row.schoolKey))];
                            if (uniqueSchoolKeys.length === 1) {
                                const schoolMatches = activeOrBlocked.filter(row => row.schoolKey === uniqueSchoolKeys[0]);
                                const matchedMeta = schoolMatches[0];
                                session.targetSchoolHash = matchedMeta.schoolHash;
                                session.targetSchool = {
                                    id: matchedMeta.schoolId,
                                    schoolKey: matchedMeta.schoolKey,
                                    hash: matchedMeta.schoolHash,
                                    nome_fantasia: matchedMeta.schoolName,
                                    atendimento_numero: matchedMeta.atendimentoNumero,
                                    cadastro_interessados_link: matchedMeta.cadastroLink
                                };

                                payload = schoolMatches.length === 1
                                    ? await resolveIdentifiedStudentOutcome(session, schoolMatches[0], session.targetSchoolHash)
                                    : buildStudentListPayload(session, schoolMatches, false);
                            } else {
                                session.matchingStudents = activeOrBlocked;
                                const uniqueSchools = [];
                                const seenKeys = new Set();
                                for (const match of activeOrBlocked) {
                                    if (!seenKeys.has(match.schoolKey)) {
                                        seenKeys.add(match.schoolKey);
                                        uniqueSchools.push({
                                            id: match.schoolId,
                                            schoolKey: match.schoolKey,
                                            hash: match.schoolHash,
                                            name: match.schoolName,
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

                                payload = { response: listResponse, options: unitOptions, isIdentified: false };
                            }
                        }
                    }
                } catch (err) {
                    console.error('Erro ao consultar API DKSoft:', err);
                    if (dksoftApiService.isTokenOrConnectionError(err) && !(await isChatbotConfigured(session.hash))) {
                        payload = await buildOfflineBlockedPayload(session);
                    } else {
                        payload = {
                            response: 'Ops, ocorreu um erro ao consultar seus dados no momento 😕. Por favor, tente novamente ou fale com a secretaria.',
                            options: [],
                            isIdentified: false
                        };
                    }
                }
            } else if (session.step === 'AWAITING_UNIT_SELECTION') {
                const choice = parseInt(text, 10);
                if (isNaN(choice) || choice < 1 || choice > session.matchingSchools.length) {
                    const unitOptions = session.matchingSchools.map((s, idx) => ({
                        id: `school_${s.schoolKey}`,
                        label: s.name,
                        value: String(idx + 1)
                    }));
                    payload = {
                        response: `Opção inválida. Por favor, escolha um número de 1 a ${session.matchingSchools.length} correspondente à unidade desejada.`,
                        options: unitOptions,
                        isIdentified: false
                    };
                } else {
                    const selectedSchool = session.matchingSchools[choice - 1];
                    session.targetSchoolHash = selectedSchool.hash;
                    session.targetSchool = {
                        id: selectedSchool.id,
                        schoolKey: selectedSchool.schoolKey,
                        hash: selectedSchool.hash,
                        nome_fantasia: selectedSchool.name,
                        atendimento_numero: selectedSchool.atendimento_numero,
                        cadastro_interessados_link: selectedSchool.cadastro_interessados_link
                    };

                    const schoolMatches = session.matchingStudents.filter(row => row.schoolKey === selectedSchool.schoolKey);
                    delete session.matchingSchools;
                    delete session.matchingStudents;

                    payload = schoolMatches.length === 1
                        ? await resolveIdentifiedStudentOutcome(session, schoolMatches[0], session.targetSchoolHash)
                        : buildStudentListPayload(session, schoolMatches, true);
                }
            } else if (session.step === 'AWAITING_STUDENT_SELECTION') {
                const choice = parseInt(text, 10);
                if (isNaN(choice) || choice < 1 || choice > session.students.length) {
                    const studentOptions = session.students.map(s => ({
                        id: `student_${s.id}`,
                        label: s.nome
                    }));
                    payload = {
                        response: `Opção inválida. Por favor, escolha um número de 1 a ${session.students.length} correspondente ao aluno desejado.`,
                        options: studentOptions,
                        isIdentified: false
                    };
                } else {
                    const selected = session.students[choice - 1];
                    const targetHash = session.targetSchoolHash || session.hash;
                    payload = await resolveIdentifiedStudentOutcome(session, {
                        id_aluno: selected.id,
                        nome: selected.nome,
                        email: selected.email,
                        data_nascimento: selected.dataNascimento,
                        matricula: selected.matricula,
                        situacao: selected.situacao
                    }, targetHash);
                }
            } else if (session.step === 'AWAITING_COURSE_SELECTION') {
                const choice = parseInt(text, 10);
                if (isNaN(choice) || choice < 1 || choice > session.courses.length) {
                    const courseOptions = session.courses.map(c => ({
                        id: `course_${c.id}`,
                        label: c.nome
                    }));
                    payload = {
                        response: `Opção inválida. Por favor, escolha um número de 1 a ${session.courses.length} correspondente ao curso desejado.`,
                        options: courseOptions,
                        isIdentified: true
                    };
                } else {
                    const selectedCourse = session.courses[choice - 1];
                    const targetHash = session.targetSchoolHash || session.hash;
                    payload = await showBoletimForCourse(targetHash, session, selectedCourse);
                }
            }
        }

        return {
            statusCode: 200,
            payload: finalizeResponsePayload(payload, session.step, isWhatsApp)
        };
    } catch (err) {
        console.error('Erro grave no processamento do ChatService:', err);
        return { statusCode: 500, payload: { error: 'Erro interno ao processar mensagem.' } };
    } finally {
        if (sessionModel.getSession(sessionId)) {
            sessionModel.getSession(sessionId).isProcessing = false;
        }
    }
}

module.exports = {
    getOfflineMessage,
    isChatbotConfigured,
    processIncomingMessage
};
