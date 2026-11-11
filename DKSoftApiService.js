/**
 * DKSOFT Chatbot - DKSoftApiService
 * Integração com a API DKSOFT v1 (https://dkapi.dksoft.com.br)
 * Autor: Vinicius P Barbosa / DKSOFT
 * Copyright © 2026.
 */

const https = require('https');

const API_BASE_URL = (process.env.DKSOFT_API_URL || 'https://dkapi.dksoft.com.br').replace(/\/+$/, '');

/**
 * Executa requisições HTTPS para a API DKSOFT
 * @param {string} endpoint Caminho do endpoint (ex: /api/v1/empresa)
 * @param {string} token Token de autenticação Bearer
 * @param {object} options Opções adicionais
 * @returns {Promise<any>}
 */
function apiRequest(endpoint, token = null, options = {}) {
    return new Promise((resolve, reject) => {
        const fullUrl = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;
        const urlObj = new URL(fullUrl);

        const headers = {
            'Accept': 'application/json',
            'User-Agent': 'DKSOFT-ChatBot/1.0',
            ...(options.headers || {})
        };

        if (token) {
            headers['Authorization'] = `Bearer ${token.trim()}`;
        }

        const reqOptions = {
            hostname: urlObj.hostname,
            port: urlObj.port || 443,
            path: `${urlObj.pathname}${urlObj.search}`,
            method: 'GET',
            headers: headers,
            timeout: options.timeout || 10000,
            rejectUnauthorized: false
        };

        const req = https.request(reqOptions, (res) => {
            let data = '';

            res.on('data', (chunk) => {
                data += chunk;
            });

            res.on('end', () => {
                let parsed = null;
                if (data && data.trim()) {
                    try {
                        parsed = JSON.parse(data);
                    } catch (e) {
                        parsed = data;
                    }
                }

                if (res.statusCode === 200) {
                    return resolve(parsed);
                }

                if (res.statusCode === 404) {
                    return resolve(null);
                }

                if (res.statusCode === 401) {
                    const err = new Error('Token ausente ou inválido.');
                    err.status = 401;
                    err.apiResponse = parsed;
                    return reject(err);
                }

                if (res.statusCode === 429) {
                    const err = new Error('Limite de utilização da API excedido. Tente novamente em instantes.');
                    err.status = 429;
                    err.apiResponse = parsed;
                    return reject(err);
                }

                const errMsg = (parsed && parsed.mensagem) || (parsed && parsed.error) || `Erro HTTP ${res.statusCode} na API DKSOFT`;
                const error = new Error(errMsg);
                error.status = res.statusCode;
                error.apiResponse = parsed;
                return reject(error);
            });
        });

        req.on('timeout', () => {
            req.destroy();
            const err = new Error('Tempo limite de conexão com a API DKSOFT excedido.');
            err.code = 'ETIMEDOUT';
            reject(err);
        });

        req.on('error', (err) => {
            reject(err);
        });

        req.end();
    });
}

/**
 * Verifica se a API DKSOFT está respondendo
 */
async function checkHealth(options = {}) {
    return await apiRequest('/api/v1/health', null, { timeout: options.timeout || 5000 });
}

/**
 * Consulta informações da empresa vinculada ao Token
 * @param {string} token 
 * @param {object} options
 */
async function getEmpresa(token, options = {}) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    return await apiRequest('/api/v1/empresa', token, options);
}

/**
 * Consulta os cursos/pacotes disponíveis da escola vinculada ao Token
 * @param {string} token
 * @param {object} options
 */
async function getPacotes(token, options = {}) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    const res = await apiRequest('/api/v1/pacotes', token, { timeout: options.timeout || 10000 });
    if (!res || !Array.isArray(res.pacotes)) return [];
    return res.pacotes;
}

const REQUIRED_CHATBOT_ROUTES = [
    { key: 'empresa', label: 'Empresa', path: '/api/v1/empresa' },
    { key: 'pacotes', label: 'Cursos / Pacotes', path: '/api/v1/pacotes' },
    { key: 'aluno_id', label: 'Aluno por ID', path: '/api/v1/alunos/id/0' },
    { key: 'aluno_matricula', label: 'Aluno por Matrícula', path: '/api/v1/alunos/matricula/0' },
    { key: 'aluno_cpf', label: 'Aluno por CPF', path: '/api/v1/alunos/cpf/00000000001' },
    { key: 'aluno_email', label: 'Aluno por E-mail', path: '/api/v1/alunos/email/verificacao@dksoft.invalid' },
    { key: 'aluno_telefone', label: 'Aluno por Telefone', path: '/api/v1/alunos/telefone/00000000001' },
    { key: 'aluno_cursos', label: 'Cursos do Aluno', path: '/api/v1/alunos/id/0/cursos' },
    { key: 'parcelas_abertas', label: 'Parcelas em Aberto', path: '/api/v1/alunos/id/0/parcelas-abertas' },
    { key: 'provas', label: 'Provas e Notas', path: '/api/v1/alunos/id/0/provas' }
];

async function probeRouteWithRetry(routePath, token, timeout = 10000) {
    const attempt = async () => {
        try {
            const data = await module.exports.apiRequest(routePath, token, { timeout });
            return { ok: true, data };
        } catch (err) {
            if (err && err.status === 400) {
                // Status 400 (ex: ID do aluno inválido) comprova que o token tem permissão na rota
                return { ok: true, data: null };
            }
            if (err && err.status === 401) {
                return { ok: false, kind: 'invalid_token', httpStatus: 401, error: err.message || 'Token ausente ou inválido.' };
            }
            if (err && err.status === 403) {
                return { ok: false, kind: 'forbidden', httpStatus: 403, error: err.message || 'O token não possui permissão para esta operação.' };
            }
            if (err && err.status === 429) {
                return { ok: false, kind: 'rate_limit', httpStatus: 429, error: err.message };
            }
            return { ok: false, kind: 'connection_error', httpStatus: err && err.status, error: (err && err.message) || 'Falha de conexão com a API DKSOFT.' };
        }
    };

    let res = await attempt();
    if (!res.ok && res.kind === 'rate_limit') {
        await new Promise(r => setTimeout(r, 1150));
        res = await attempt();
    }
    return res;
}

/**
 * Valida se o token tem conexão e permissão em todas as rotas necessárias para o ChatBot
 * @param {string} token
 * @param {object} options
 */
async function validateTokenPermissions(token, options = {}) {
    const cleanToken = (token || '').toString().trim();
    if (!cleanToken) {
        return {
            valid: false,
            status: 'missing_token',
            missingRoutes: [],
            message: 'Token da API DKSOFT não informado.'
        };
    }

    let empresa = options.empresa || null;
    const routesToCheck = options.skipEmpresa
        ? REQUIRED_CHATBOT_ROUTES.filter(r => r.key !== 'empresa')
        : REQUIRED_CHATBOT_ROUTES.slice();

    const concurrency = Math.max(1, Math.min(2, options.concurrency || 2));
    const missingRoutes = [];
    const connectionErrors = [];
    let invalidTokenMsg = null;

    for (let i = 0; i < routesToCheck.length; i += concurrency) {
        const batch = routesToCheck.slice(i, i + concurrency);
        const batchResults = await Promise.all(
            batch.map(async (route) => ({
                route,
                res: await probeRouteWithRetry(route.path, cleanToken, options.timeout || 10000)
            }))
        );

        for (const { route, res } of batchResults) {
            if (res.ok) {
                if (route.key === 'empresa' && res.data) {
                    empresa = res.data;
                }
            } else if (res.kind === 'invalid_token') {
                invalidTokenMsg = res.error;
            } else if (res.kind === 'forbidden') {
                missingRoutes.push({ key: route.key, label: route.label, path: route.path });
            } else {
                connectionErrors.push({ route, error: res.error });
            }
        }

        if (invalidTokenMsg) break;
    }

    if (invalidTokenMsg) {
        return {
            valid: false,
            status: 'invalid_token',
            missingRoutes: [],
            message: invalidTokenMsg
        };
    }

    if (missingRoutes.length > 0) {
        const missingLabels = missingRoutes.map(r => r.label).join(', ');
        return {
            valid: false,
            status: 'missing_permissions',
            empresa,
            missingRoutes,
            message: `Este token não possui todas as permissões necessárias na API DKSOFT (rotas bloqueadas: ${missingLabels}). Entre em contato com o suporte DKSoft para liberar o acesso completo do token.`
        };
    }

    if (connectionErrors.length > 0) {
        return {
            valid: false,
            status: 'connection_error',
            empresa,
            missingRoutes: [],
            message: connectionErrors[0].error || 'Falha ao validar conexão com as rotas da API DKSOFT.'
        };
    }

    return {
        valid: true,
        status: 'online',
        empresa,
        missingRoutes: [],
        message: 'Conexão, token e permissões válidos.'
    };
}

/**
 * Testa a saúde da API (/api/v1/health), a conexão e todas as permissões do token de uma escola
 * @param {string} token
 * @param {object} options
 */
async function testSchoolConnection(token, options = {}) {
    const cleanToken = (token || '').toString().trim();
    let apiHealthy = Boolean(options.skipHealthCheck);

    if (!options.skipHealthCheck) {
        try {
            const health = await module.exports.checkHealth({ timeout: options.healthTimeout || 5000 });
            apiHealthy = Boolean(health && health.status !== 'erro');
        } catch (healthErr) {
            return {
                valid: false,
                apiHealthy: false,
                status: 'api_offline',
                missingRoutes: [],
                message: healthErr.message || 'API DKSOFT indisponível no momento.'
            };
        }
    }

    if (!cleanToken) {
        return {
            valid: false,
            apiHealthy,
            status: 'missing_token',
            missingRoutes: [],
            message: 'Token da API DKSOFT não informado.'
        };
    }

    const permRes = await module.exports.validateTokenPermissions(cleanToken, options);
    if (permRes.valid && (!permRes.empresa || (!permRes.empresa.codigo && !permRes.empresa.nome_fantasia && !permRes.empresa.razao_social))) {
        return {
            valid: false,
            apiHealthy,
            status: 'invalid_token',
            missingRoutes: [],
            message: 'Token inválido ou empresa não localizada na API DKSOFT.'
        };
    }

    return {
        valid: permRes.valid,
        apiHealthy,
        status: permRes.status,
        empresa: permRes.empresa || null,
        missingRoutes: permRes.missingRoutes || [],
        message: permRes.message
    };
}

/**
 * Consulta os parâmetros de nota mínima e frequência
 * @param {string} token 
 */
async function getParametros(token) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    return await apiRequest('/api/v1/parametros', token);
}

/**
 * Consulta aluno pelo ID numérico
 * @param {string} token 
 * @param {number|string} id 
 */
async function getAlunoPorId(token, id) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    return await apiRequest(`/api/v1/alunos/id/${encodeURIComponent(id)}`, token);
}

/**
 * Consulta aluno pela matrícula
 * @param {string} token 
 * @param {string} matricula 
 */
async function getAlunoPorMatricula(token, matricula) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    return await apiRequest(`/api/v1/alunos/matricula/${encodeURIComponent(matricula.trim())}`, token);
}

/**
 * Consulta aluno pelo CPF (envia apenas dígitos)
 * @param {string} token 
 * @param {string} cpf 
 */
async function getAlunoPorCpf(token, cpf) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    const cleanCpf = cpf.replace(/\D/g, '');
    return await apiRequest(`/api/v1/alunos/cpf/${encodeURIComponent(cleanCpf)}`, token);
}

/**
 * Consulta aluno pelo e-mail
 * @param {string} token 
 * @param {string} email 
 */
async function getAlunoPorEmail(token, email) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    return await apiRequest(`/api/v1/alunos/email/${encodeURIComponent(email.trim().toLowerCase())}`, token);
}

/**
 * Consulta correspondências de telefone entre alunos e responsáveis
 * @param {string} token 
 * @param {string} telefone 
 */
async function getAlunosPorTelefone(token, telefone) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    const cleanPhone = telefone.replace(/\D/g, '');
    const res = await apiRequest(`/api/v1/alunos/telefone/${encodeURIComponent(cleanPhone)}`, token);
    if (!res || !res.resultados) return [];
    return res.resultados;
}

/**
 * Consulta as matrículas e os cursos vinculados ao aluno
 * @param {string} token 
 * @param {number|string} idAluno 
 */
async function getCursosAluno(token, idAluno) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    const res = await apiRequest(`/api/v1/alunos/id/${encodeURIComponent(idAluno)}/cursos`, token);
    if (!res || !res.cursos) return [];
    return res.cursos;
}

/**
 * Consulta parcelas financeiras em aberto do aluno
 * @param {string} token 
 * @param {number|string} idAluno 
 */
async function getParcelasAbertas(token, idAluno) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    const res = await apiRequest(`/api/v1/alunos/id/${encodeURIComponent(idAluno)}/parcelas-abertas`, token);
    if (!res || !res.parcelas) return [];
    return res.parcelas;
}

/**
 * Consulta histórico de provas e notas do aluno
 * @param {string} token 
 * @param {number|string} idAluno 
 */
async function getProvasAluno(token, idAluno) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    const res = await apiRequest(`/api/v1/alunos/id/${encodeURIComponent(idAluno)}/provas`, token);
    if (!res || !res.provas) return [];
    return res.provas;
}

/**
 * Consulta histórico de presenças do aluno
 * @param {string} token 
 * @param {number|string} idAluno 
 */
async function getPresencasAluno(token, idAluno) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    return await apiRequest(`/api/v1/alunos/id/${encodeURIComponent(idAluno)}/presencas`, token);
}

/**
 * Busca inteligente de alunos por CPF, E-mail, Telefone ou Matrícula
 * Retorna uma lista de alunos normalizados
 * @param {string} token 
 * @param {string} input Texto digitado pelo usuário (CPF, E-mail, Telefone, Matrícula)
 * @returns {Promise<Array<any>>}
 */
async function buscarAlunosIdentificacao(token, input) {
    if (!token) throw new Error('Token da API DKSOFT não informado para esta escola.');
    const trimmed = (input || '').trim();
    if (!trimmed) return [];

    const digits = trimmed.replace(/\D/g, '');
    const isEmail = trimmed.includes('@');

    const alunosEncontrados = new Map();

    function addAluno(alunoData) {
        if (!alunoData || !alunoData.id_aluno) return;
        const id = alunoData.id_aluno;
        if (!alunosEncontrados.has(id)) {
            alunosEncontrados.set(id, {
                id_aluno: alunoData.id_aluno,
                matricula: alunoData.matricula ? String(alunoData.matricula).trim() : '',
                nome: alunoData.nome ? alunoData.nome.trim() : (alunoData.nome_aluno ? alunoData.nome_aluno.trim() : 'Aluno'),
                cpf: alunoData.cpf ? String(alunoData.cpf).trim() : '',
                email: alunoData.email ? alunoData.email.trim() : '',
                situacao: alunoData.situacao ? alunoData.situacao.trim() : 'A',
                data_nascimento: alunoData.data_nascimento || null,
                celular: alunoData.celular || alunoData.telefone || null,
                responsavel: alunoData.responsavel || null
            });
        }
    }

    try {
        if (isEmail) {
            const aluno = await getAlunoPorEmail(token, trimmed);
            if (aluno) addAluno(aluno);
        } else if (digits.length === 11) {
            // Pode ser CPF ou Celular (com DDD)
            try {
                const alunoCpf = await getAlunoPorCpf(token, digits);
                if (alunoCpf) addAluno(alunoCpf);
            } catch (e) {}

            // Se não encontrou por CPF, tenta como telefone
            if (alunosEncontrados.size === 0) {
                try {
                    const phoneResults = await getAlunosPorTelefone(token, digits);
                    if (Array.isArray(phoneResults)) {
                        for (const item of phoneResults) {
                            if (item.aluno) {
                                addAluno(item.aluno);
                            } else if (item.id_aluno) {
                                addAluno({
                                    id_aluno: item.id_aluno,
                                    matricula: item.matricula,
                                    nome: item.nome_aluno,
                                    situacao: 'A'
                                });
                            }
                        }
                    }
                } catch (e) {}
            }
        } else if (digits.length === 10) {
            // Telefone fixo ou celular antigo com DDD
            try {
                const phoneResults = await getAlunosPorTelefone(token, digits);
                if (Array.isArray(phoneResults)) {
                    for (const item of phoneResults) {
                        if (item.aluno) addAluno(item.aluno);
                    }
                }
            } catch (e) {}
        } else {
            // Tenta por matrícula
            try {
                const alunoMat = await getAlunoPorMatricula(token, trimmed);
                if (alunoMat) addAluno(alunoMat);
            } catch (e) {}

            // Se for número, tenta por ID
            if (alunosEncontrados.size === 0 && /^\d+$/.test(trimmed)) {
                try {
                    const alunoId = await getAlunoPorId(token, trimmed);
                    if (alunoId) addAluno(alunoId);
                } catch (e) {}
            }
        }
    } catch (err) {
        console.error('[DKSoftApiService] Erro na busca de alunos:', err.message);
        throw err;
    }

    return Array.from(alunosEncontrados.values());
}

module.exports = {
    API_BASE_URL,
    REQUIRED_CHATBOT_ROUTES,
    apiRequest,
    checkHealth,
    getEmpresa,
    getPacotes,
    validateTokenPermissions,
    testSchoolConnection,
    getParametros,
    getAlunoPorId,
    getAlunoPorMatricula,
    getAlunoPorCpf,
    getAlunoPorEmail,
    getAlunosPorTelefone,
    getCursosAluno,
    getParcelasAbertas,
    getProvasAluno,
    getPresencasAluno,
    buscarAlunosIdentificacao
};
