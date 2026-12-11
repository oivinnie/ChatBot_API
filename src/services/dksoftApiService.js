/**
 * DKSOFT Chatbot - DKSoftApiService
 * Integração com a API DKSOFT v1
 */

const https = require('https');
const env = require('../config/env');

const API_BASE_URL = env.dksoftApiUrl;

const TOKEN_VALID_TTL_MS = 5 * 60 * 1000; // 5 minutos quando validado com sucesso
const TOKEN_INVALID_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutos sem novas requisições quando token inválido/sem permissão
const TOKEN_OFFLINE_COOLDOWN_MS = 60 * 1000; // 1 minuto de cooldown em falha de rede/timeout/5xx
const TOKEN_RATE_LIMIT_COOLDOWN_MS = 15 * 1000; // 15 segundos de pausa em erro 429

const tokenHealthCache = new Map(); // cleanToken -> { valid, status, message, timestamp, ttl }
const inflightTokenChecks = new Map(); // cleanToken -> Promise<boolean>

function getCachedTokenHealth(token) {
    const clean = (token || '').toString().trim();
    if (!clean) return null;
    const entry = tokenHealthCache.get(clean);
    if (!entry) return null;
    if (Date.now() - entry.timestamp >= entry.ttl) {
        tokenHealthCache.delete(clean);
        return null;
    }
    return entry;
}

function markTokenHealth(token, { valid, status = 'online', message = '', ttl = null } = {}) {
    const clean = (token || '').toString().trim();
    if (!clean) return;
    const defaultTtl = valid ? TOKEN_VALID_TTL_MS : TOKEN_INVALID_COOLDOWN_MS;
    tokenHealthCache.set(clean, {
        valid: Boolean(valid),
        status,
        message,
        timestamp: Date.now(),
        ttl: typeof ttl === 'number' && ttl > 0 ? ttl : defaultTtl
    });
}

function clearTokenHealth(token = null) {
    if (token === null || token === undefined) {
        tokenHealthCache.clear();
        inflightTokenChecks.clear();
        return;
    }
    const clean = String(token).trim();
    if (!clean) return;
    tokenHealthCache.delete(clean);
    inflightTokenChecks.delete(clean);
}

function isTokenOrConnectionError(err) {
    if (!err) return false;
    if (err.isCircuitOpen) return true;
    if (err.status === 401 || err.status === 403 || err.status === 429) return true;
    if (typeof err.status === 'number' && err.status >= 500) return true;
    if (!err.status) return true; // Erros de rede, DNS ou timeout (ETIMEDOUT, ECONNREFUSED, etc.)
    return false;
}

function isIgnorableLookupError(err) {
    return Boolean(err && (err.status === 400 || err.status === 404 || err.status === 422));
}

/**
 * Executa requisições HTTPS para a API DKSOFT
 * @param {string} endpoint Caminho do endpoint (ex: /api/v1/empresa)
 * @param {string} token Token de autenticação Bearer
 * @param {object} options Opções adicionais
 * @returns {Promise<any>}
 */
function apiRequest(endpoint, token = null, options = {}) {
    return new Promise((resolve, reject) => {
        const cleanToken = token ? String(token).trim() : '';

        if (cleanToken && !options.bypassCircuitBreaker) {
            const cachedHealth = getCachedTokenHealth(cleanToken);
            if (cachedHealth && cachedHealth.valid === false) {
                const circuitErr = new Error(cachedHealth.message || 'Token ausente, inválido ou sem conexão.');
                circuitErr.isCircuitOpen = true;
                circuitErr.healthStatus = cachedHealth.status;
                circuitErr.status = cachedHealth.status === 'invalid_token'
                    ? 401
                    : (cachedHealth.status === 'forbidden' || cachedHealth.status === 'missing_permissions' ? 403 : 503);
                return reject(circuitErr);
            }
        }

        const fullUrl = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;
        const urlObj = new URL(fullUrl);

        const headers = {
            'Accept': 'application/json',
            'User-Agent': 'DKSOFT-ChatBot/1.0',
            ...(options.headers || {})
        };

        if (cleanToken) {
            headers['Authorization'] = `Bearer ${cleanToken}`;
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

        const trackHealth = Boolean(cleanToken && !options.skipHealthTracking);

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
                    if (trackHealth && !options.isPermissionProbe) {
                        const isEmpresaRoute = urlObj.pathname.endsWith('/empresa');
                        const empresaValid = !isEmpresaRoute || Boolean(parsed && (parsed.codigo || parsed.nome_fantasia || parsed.razao_social));
                        if (empresaValid) {
                            markTokenHealth(cleanToken, {
                                valid: true,
                                status: 'online',
                                message: 'Conexão ativa.',
                                ttl: TOKEN_VALID_TTL_MS
                            });
                        }
                    }
                    return resolve(parsed);
                }

                if (res.statusCode === 404) {
                    return resolve(null);
                }

                if (res.statusCode === 401) {
                    if (trackHealth) {
                        markTokenHealth(cleanToken, {
                            valid: false,
                            status: 'invalid_token',
                            message: 'Token ausente ou inválido.',
                            ttl: TOKEN_INVALID_COOLDOWN_MS
                        });
                    }
                    const err = new Error('Token ausente ou inválido.');
                    err.status = 401;
                    err.apiResponse = parsed;
                    return reject(err);
                }

                if (res.statusCode === 403) {
                    const errMsg403 = (parsed && parsed.mensagem) || (parsed && parsed.error) || 'O token não possui permissão para esta operação.';
                    if (trackHealth && !options.isPermissionProbe) {
                        markTokenHealth(cleanToken, {
                            valid: false,
                            status: 'forbidden',
                            message: errMsg403,
                            ttl: TOKEN_INVALID_COOLDOWN_MS
                        });
                    }
                    const err = new Error(errMsg403);
                    err.status = 403;
                    err.apiResponse = parsed;
                    return reject(err);
                }

                if (res.statusCode === 429) {
                    if (trackHealth && !options.isPermissionProbe) {
                        markTokenHealth(cleanToken, {
                            valid: false,
                            status: 'rate_limit',
                            message: 'Limite de utilização da API excedido. Tente novamente em instantes.',
                            ttl: TOKEN_RATE_LIMIT_COOLDOWN_MS
                        });
                    }
                    const err = new Error('Limite de utilização da API excedido. Tente novamente em instantes.');
                    err.status = 429;
                    err.apiResponse = parsed;
                    return reject(err);
                }

                const errMsg = (parsed && parsed.mensagem) || (parsed && parsed.error) || `Erro HTTP ${res.statusCode} na API DKSOFT`;
                if (trackHealth && !options.isPermissionProbe && res.statusCode >= 500) {
                    markTokenHealth(cleanToken, {
                        valid: false,
                        status: 'api_offline',
                        message: errMsg,
                        ttl: TOKEN_OFFLINE_COOLDOWN_MS
                    });
                }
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
            if (trackHealth && !options.isPermissionProbe) {
                markTokenHealth(cleanToken, {
                    valid: false,
                    status: 'connection_error',
                    message: err.message,
                    ttl: TOKEN_OFFLINE_COOLDOWN_MS
                });
            }
            reject(err);
        });

        req.on('error', (err) => {
            if (trackHealth && !options.isPermissionProbe) {
                markTokenHealth(cleanToken, {
                    valid: false,
                    status: 'connection_error',
                    message: err.message || 'Falha de conexão com a API DKSOFT.',
                    ttl: TOKEN_OFFLINE_COOLDOWN_MS
                });
            }
            reject(err);
        });

        req.end();
    });
}

async function checkHealth(options = {}) {
    return await apiRequest('/api/v1/health', null, { timeout: options.timeout || 5000 });
}

async function getEmpresa(token, options = {}) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    return await apiRequest('/api/v1/empresa', token, options);
}

async function verifyTokenActive(token) {
    const cleanToken = (token || '').toString().trim();
    if (!cleanToken) return false;

    const cached = getCachedTokenHealth(cleanToken);
    if (cached) {
        return cached.valid;
    }

    if (inflightTokenChecks.has(cleanToken)) {
        return await inflightTokenChecks.get(cleanToken);
    }

    const checkPromise = (async () => {
        try {
            const empresa = await module.exports.getEmpresa(cleanToken, {
                timeout: 5000,
                bypassCircuitBreaker: true
            });
            const isValidEmpresa = Boolean(empresa && (empresa.codigo || empresa.nome_fantasia || empresa.razao_social));
            if (!isValidEmpresa) {
                markTokenHealth(cleanToken, {
                    valid: false,
                    status: 'invalid_token',
                    message: 'Token inválido ou empresa não localizada na API DKSOFT.',
                    ttl: TOKEN_INVALID_COOLDOWN_MS
                });
                return false;
            }
            markTokenHealth(cleanToken, {
                valid: true,
                status: 'online',
                message: 'Conexão ativa.',
                ttl: TOKEN_VALID_TTL_MS
            });
            return true;
        } catch (err) {
            if (!getCachedTokenHealth(cleanToken)) {
                const isAuthErr = err && (err.status === 401 || err.status === 403);
                markTokenHealth(cleanToken, {
                    valid: false,
                    status: isAuthErr ? 'invalid_token' : 'connection_error',
                    message: (err && err.message) || 'Falha ao validar token na API DKSOFT.',
                    ttl: isAuthErr ? TOKEN_INVALID_COOLDOWN_MS : TOKEN_OFFLINE_COOLDOWN_MS
                });
            }
            return false;
        } finally {
            inflightTokenChecks.delete(cleanToken);
        }
    })();

    inflightTokenChecks.set(cleanToken, checkPromise);
    return await checkPromise;
}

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
            const data = await module.exports.apiRequest(routePath, token, {
                timeout,
                bypassCircuitBreaker: true,
                isPermissionProbe: true
            });
            return { ok: true, data };
        } catch (err) {
            if (err && err.status === 400) {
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
        markTokenHealth(cleanToken, {
            valid: false,
            status: 'invalid_token',
            message: invalidTokenMsg,
            ttl: TOKEN_INVALID_COOLDOWN_MS
        });
        return {
            valid: false,
            status: 'invalid_token',
            missingRoutes: [],
            message: invalidTokenMsg
        };
    }

    if (missingRoutes.length > 0) {
        const missingLabels = missingRoutes.map(r => r.label).join(', ');
        const msg = `Este token não possui todas as permissões necessárias na API DKSOFT (rotas bloqueadas: ${missingLabels}). Entre em contato com o suporte DKSoft para liberar o acesso completo do token.`;
        markTokenHealth(cleanToken, {
            valid: false,
            status: 'missing_permissions',
            message: msg,
            ttl: TOKEN_INVALID_COOLDOWN_MS
        });
        return {
            valid: false,
            status: 'missing_permissions',
            empresa,
            missingRoutes,
            message: msg
        };
    }

    if (connectionErrors.length > 0) {
        const connMsg = connectionErrors[0].error || 'Falha ao validar conexão com as rotas da API DKSOFT.';
        markTokenHealth(cleanToken, {
            valid: false,
            status: 'connection_error',
            message: connMsg,
            ttl: TOKEN_OFFLINE_COOLDOWN_MS
        });
        return {
            valid: false,
            status: 'connection_error',
            empresa,
            missingRoutes: [],
            message: connMsg
        };
    }

    markTokenHealth(cleanToken, {
        valid: true,
        status: 'online',
        message: 'Conexão, token e permissões válidos.',
        ttl: TOKEN_VALID_TTL_MS
    });

    return {
        valid: true,
        status: 'online',
        empresa,
        missingRoutes: [],
        message: 'Conexão, token e permissões válidos.'
    };
}

async function testSchoolConnection(token, options = {}) {
    const cleanToken = (token || '').toString().trim();
    let apiHealthy = Boolean(options.skipHealthCheck);

    if (!options.skipHealthCheck) {
        try {
            const health = await module.exports.checkHealth({ timeout: options.healthTimeout || 5000 });
            apiHealthy = Boolean(health && health.status !== 'erro');
        } catch (healthErr) {
            if (cleanToken) {
                markTokenHealth(cleanToken, {
                    valid: false,
                    status: 'api_offline',
                    message: healthErr.message || 'API DKSOFT indisponível no momento.',
                    ttl: TOKEN_OFFLINE_COOLDOWN_MS
                });
            }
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
        markTokenHealth(cleanToken, {
            valid: false,
            status: 'invalid_token',
            message: 'Token inválido ou empresa não localizada na API DKSOFT.',
            ttl: TOKEN_INVALID_COOLDOWN_MS
        });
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

async function getParametros(token) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    return await apiRequest('/api/v1/parametros', token);
}

async function getAlunoPorId(token, id) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    return await apiRequest(`/api/v1/alunos/id/${encodeURIComponent(id)}`, token);
}

async function getAlunoPorMatricula(token, matricula) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    return await apiRequest(`/api/v1/alunos/matricula/${encodeURIComponent(matricula.trim())}`, token);
}

async function getAlunoPorCpf(token, cpf) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    const cleanCpf = cpf.replace(/\D/g, '');
    return await apiRequest(`/api/v1/alunos/cpf/${encodeURIComponent(cleanCpf)}`, token);
}

async function getAlunoPorEmail(token, email) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    return await apiRequest(`/api/v1/alunos/email/${encodeURIComponent(email.trim().toLowerCase())}`, token);
}

async function getAlunosPorTelefone(token, telefone) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    const cleanPhone = telefone.replace(/\D/g, '');
    const res = await apiRequest(`/api/v1/alunos/telefone/${encodeURIComponent(cleanPhone)}`, token);
    if (!res || !res.resultados) return [];
    return res.resultados;
}

async function getCursosAluno(token, idAluno) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    const res = await apiRequest(`/api/v1/alunos/id/${encodeURIComponent(idAluno)}/cursos`, token);
    if (!res || !res.cursos) return [];
    return res.cursos;
}

async function getParcelasAbertas(token, idAluno) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    const res = await apiRequest(`/api/v1/alunos/id/${encodeURIComponent(idAluno)}/parcelas-abertas`, token);
    if (!res || !res.parcelas) return [];
    return res.parcelas;
}

async function getProvasAluno(token, idAluno) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    const res = await apiRequest(`/api/v1/alunos/id/${encodeURIComponent(idAluno)}/provas`, token);
    if (!res || !res.provas) return [];
    return res.provas;
}

async function getPresencasAluno(token, idAluno) {
    if (!token) throw new Error('Token da API DKSOFT não informado.');
    return await apiRequest(`/api/v1/alunos/id/${encodeURIComponent(idAluno)}/presencas`, token);
}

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

    function addPhoneResults(phoneResults) {
        if (!Array.isArray(phoneResults)) return;
        for (const item of phoneResults) {
            if (item && item.aluno) {
                addAluno(item.aluno);
            } else if (item && item.id_aluno) {
                addAluno({
                    id_aluno: item.id_aluno,
                    matricula: item.matricula,
                    nome: item.nome_aluno,
                    situacao: 'A'
                });
            }
        }
    }

    try {
        if (isEmail) {
            try {
                const aluno = await getAlunoPorEmail(token, trimmed);
                if (aluno) addAluno(aluno);
            } catch (e) {
                if (!isIgnorableLookupError(e)) throw e;
            }
        } else if (digits.length === 11) {
            try {
                const alunoCpf = await getAlunoPorCpf(token, digits);
                if (alunoCpf) addAluno(alunoCpf);
            } catch (e) {
                if (!isIgnorableLookupError(e)) throw e;
            }

            if (alunosEncontrados.size === 0) {
                try {
                    const phoneResults = await getAlunosPorTelefone(token, digits);
                    addPhoneResults(phoneResults);
                } catch (e) {
                    if (!isIgnorableLookupError(e)) throw e;
                }
            }
        } else if (digits.length === 10) {
            try {
                const phoneResults = await getAlunosPorTelefone(token, digits);
                addPhoneResults(phoneResults);
            } catch (e) {
                if (!isIgnorableLookupError(e)) throw e;
            }
        } else if (/^\d+$/.test(trimmed)) {
            try {
                const alunoId = await getAlunoPorId(token, trimmed);
                if (alunoId) addAluno(alunoId);
            } catch (e) {
                if (!isIgnorableLookupError(e)) throw e;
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
    TOKEN_VALID_TTL_MS,
    TOKEN_INVALID_COOLDOWN_MS,
    TOKEN_OFFLINE_COOLDOWN_MS,
    apiRequest,
    checkHealth,
    getEmpresa,
    verifyTokenActive,
    getCachedTokenHealth,
    markTokenHealth,
    clearTokenHealth,
    isTokenOrConnectionError,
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
