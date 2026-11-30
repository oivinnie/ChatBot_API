/**
 * DKSOFT Chatbot - Admin Dashboard frontend logic
 * Copyright © 2026.
 */

window.dkchatbot = function dkchatbot() {
    return 'Vinicius P Barbosa';
};

const themes = {
    indigo: {
        bgColor: '#e0e7ff',
        primaryGradient: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
        bodyBg: 'radial-gradient(at 0% 0%, rgba(79, 70, 229, 0.18) 0px, transparent 55%), radial-gradient(at 100% 0%, rgba(6, 182, 212, 0.16) 0px, transparent 55%), radial-gradient(at 50% 100%, rgba(124, 58, 237, 0.14) 0px, transparent 55%), linear-gradient(135deg, #e0e7ff 0%, #ede9fe 50%, #dbeafe 100%)'
    },
    blue: {
        bgColor: '#dbeafe',
        primaryGradient: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
        bodyBg: 'radial-gradient(at 0% 0%, rgba(2, 132, 199, 0.18) 0px, transparent 55%), radial-gradient(at 100% 0%, rgba(56, 189, 248, 0.15) 0px, transparent 55%), linear-gradient(135deg, #dbeafe 0%, #e0f2fe 55%, #cffafe 100%)'
    },
    green: {
        bgColor: '#d1fae5',
        primaryGradient: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
        bodyBg: 'radial-gradient(at 0% 0%, rgba(5, 150, 105, 0.18) 0px, transparent 55%), radial-gradient(at 100% 0%, rgba(52, 211, 153, 0.15) 0px, transparent 55%), linear-gradient(135deg, #d1fae5 0%, #dcfce7 55%, #ccfbf1 100%)'
    },
    pink: {
        bgColor: '#fce7f3',
        primaryGradient: 'linear-gradient(135deg, #db2777 0%, #be185d 100%)',
        bodyBg: 'radial-gradient(at 0% 0%, rgba(219, 39, 119, 0.18) 0px, transparent 55%), radial-gradient(at 100% 0%, rgba(244, 114, 182, 0.15) 0px, transparent 55%), linear-gradient(135deg, #fce7f3 0%, #fae8ff 55%, #ffe4e6 100%)'
    },
    amber: {
        bgColor: '#fef3c7',
        primaryGradient: 'linear-gradient(135deg, #d97706 0%, #b45309 100%)',
        bodyBg: 'radial-gradient(at 0% 0%, rgba(217, 119, 6, 0.18) 0px, transparent 55%), radial-gradient(at 100% 0%, rgba(251, 191, 36, 0.15) 0px, transparent 55%), linear-gradient(135deg, #fef3c7 0%, #ffedd5 55%, #fef9c3 100%)'
    },
    gray: {
        bgColor: '#cbd5e1',
        primaryGradient: 'linear-gradient(135deg, #374151 0%, #1f2937 100%)',
        bodyBg: 'radial-gradient(at 0% 0%, rgba(55, 65, 81, 0.18) 0px, transparent 55%), radial-gradient(at 100% 0%, rgba(148, 163, 184, 0.16) 0px, transparent 55%), linear-gradient(135deg, #cbd5e1 0%, #e2e8f0 50%, #f1f5f9 100%)'
    }
};

function applyTheme(themeName) {
    const theme = themes[themeName] || themes.indigo;
    document.documentElement.style.setProperty('--bg-color', theme.bgColor);
    document.documentElement.style.setProperty('--primary-gradient', theme.primaryGradient);
    document.documentElement.style.setProperty('--user-bubble', theme.primaryGradient);
    document.body.style.backgroundImage = theme.bodyBg;
}

// Hash público do widget (carregado em memória somente após autenticação via sessão HttpOnly)
let hash = '';

// DOM Elements - Login Section
const loginSection = document.getElementById('loginSection');
const loginSchoolId = document.getElementById('loginSchoolId');
const loginSchoolCnpj = document.getElementById('loginSchoolCnpj');
const loginValidateBtn = document.getElementById('loginValidateBtn');

// DOM Elements - Config Section
const configSection = document.getElementById('configSection');
const addSchoolBtn = document.getElementById('addSchoolBtn');
const schoolsCountBadge = document.getElementById('schoolsCountBadge');
const franchiseModeBadge = document.getElementById('franchiseModeBadge');
const franchiseNameGroup = document.getElementById('franchiseNameGroup');
const franchiseNameInput = document.getElementById('franchiseName');
const schoolsToolbar = document.getElementById('schoolsToolbar');
const schoolSearchInput = document.getElementById('schoolSearchInput');
const schoolsFilterCount = document.getElementById('schoolsFilterCount');
const schoolsListEl = document.getElementById('schoolsList');

const botEmoji = document.getElementById('botEmoji');
const themeSelect = document.getElementById('themeSelect');

const showFinanceiro = document.getElementById('showFinanceiro');
const showBoletim = document.getElementById('showBoletim');
const showValidador = document.getElementById('showValidador');
const showPortalAluno = document.getElementById('showPortalAluno');
const showInteressados = document.getElementById('showInteressados');
const showTodasParcelas = document.getElementById('showTodasParcelas');

const widgetPosition = document.getElementById('widgetPosition');
const widgetText = document.getElementById('widgetText');
const widgetTestLink = document.getElementById('widgetTestLink');
const widgetPreviewStage = document.getElementById('widgetPreviewStage');
const widgetPreviewBubble = document.getElementById('widgetPreviewBubble');
const widgetPreviewLauncher = document.getElementById('widgetPreviewLauncher');

const saveBtn = document.getElementById('saveBtn');
const unsavedChangesBadge = document.getElementById('unsavedChangesBadge');

// DOM Elements - Add School Modal
const addSchoolModal = document.getElementById('addSchoolModal');
const addSchoolModalDescription = document.getElementById('addSchoolModalDescription');
const addSchoolForm = document.getElementById('addSchoolForm');
const newSchoolToken = document.getElementById('newSchoolToken');
const newSchoolWhatsapp = document.getElementById('newSchoolWhatsapp');
const newSchoolCadastroLink = document.getElementById('newSchoolCadastroLink');
const addSchoolError = document.getElementById('addSchoolError');
const cancelAddSchoolBtn = document.getElementById('cancelAddSchoolBtn');
const closeAddSchoolModalX = document.getElementById('closeAddSchoolModalX');
const confirmAddSchoolBtn = document.getElementById('confirmAddSchoolBtn');
const selectPrincipalModal = document.getElementById('selectPrincipalModal');
const selectPrincipalDescription = document.getElementById('selectPrincipalDescription');
const newPrincipalSelect = document.getElementById('newPrincipalSelect');
const cancelSelectPrincipalBtn = document.getElementById('cancelSelectPrincipalBtn');
const closeSelectPrincipalModalX = document.getElementById('closeSelectPrincipalModalX');
const confirmSelectPrincipalBtn = document.getElementById('confirmSelectPrincipalBtn');

// Estado em memória das escolas gerenciadas
let schoolsData = [];
let primarySchoolInfo = { id_atendimento: '', nome_fantasia: '', cnpj: '' };
const expandedLinkIds = new Set();
const schoolHealthState = new Map();
let schoolFilterQuery = '';

function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function suggestTwoWords(schools) {
    if (!Array.isArray(schools) || schools.length === 0) return '';
    const first = schools.find(s => s && s.nome_fantasia && s.nome_fantasia.trim());
    if (!first) return '';
    return first.nome_fantasia.trim().split(/\s+/).slice(0, 2).join(' ').slice(0, 20);
}

function maskToken(token) {
    const clean = (token || '').toString().trim();
    if (!clean) return 'Não informado';
    if (clean.length <= 8) return '••••' + clean.slice(-4);
    return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

function isAutoDksoftLink(url) {
    const clean = (url || '').toString().trim();
    return !clean || clean.startsWith('https://appdksoft.com.br/leads/');
}

function markDirty(isDirty = true) {
    if (!unsavedChangesBadge) return;
    if (isDirty) {
        unsavedChangesBadge.classList.add('visible');
    } else {
        unsavedChangesBadge.classList.remove('visible');
    }
}

function updateWidgetPreview() {
    if (widgetPreviewBubble && widgetText) {
        const txt = widgetText.value.trim() || 'Posso ajudar?';
        widgetPreviewBubble.textContent = txt;
    }
    if (widgetPreviewLauncher && botEmoji) {
        widgetPreviewLauncher.textContent = botEmoji.value || '🤖';
    }
    if (widgetPreviewStage && widgetPosition) {
        if (widgetPosition.value === 'left') {
            widgetPreviewStage.classList.add('pos-left');
        } else {
            widgetPreviewStage.classList.remove('pos-left');
        }
    }
}

let waPollingTimer = null;

function showLoginView() {
    if (waPollingTimer) {
        clearInterval(waPollingTimer);
        waPollingTimer = null;
    }
    hash = '';
    document.body.classList.remove('admin-panel-active');
    loginSection.style.display = 'flex';
    configSection.style.display = 'none';
    applyTheme('indigo'); // Tema padrão para login
}

function redirectToLogin() {
    localStorage.removeItem('school_hash');
    if (window.location.search) {
        window.history.replaceState(null, '', window.location.pathname);
    }
    showLoginView();
}

function handleAuthFailure(response) {
    if (response && response.status === 401) {
        redirectToLogin();
        return true;
    }
    return false;
}

// Controla o fluxo de exibição das telas usando a sessão autenticada no servidor
async function setupPageFlow() {
    if (waPollingTimer) {
        clearInterval(waPollingTimer);
        waPollingTimer = null;
    }
    if (window.location.search) {
        window.history.replaceState(null, '', window.location.pathname);
    }

    try {
        const sessionRes = await fetch('/api/escola/session');
        const sessionData = await sessionRes.json().catch(() => ({ authenticated: false }));
        if (sessionRes.ok && sessionData.authenticated) {
            document.body.classList.add('admin-panel-active');
            loginSection.style.display = 'none';
            configSection.style.display = 'flex';
            await loadConfig();
            checkWhatsAppStatus();
            waPollingTimer = setInterval(checkWhatsAppStatus, 3000);
            return;
        }
    } catch (err) {
        console.error('Erro ao verificar sessão do painel:', err);
    }

    showLoginView();
}

// Desloga/Troca de escola
async function logoutSchool() {
    try {
        await fetch('/api/escola/logout', { method: 'POST' });
    } catch (err) {}
    localStorage.removeItem('school_hash');
    showLoginView();
}

// Habilita ou desabilita campos de configuração
function disableConfigFields(disabled) {
    const fields = [
        addSchoolBtn, franchiseNameInput, schoolSearchInput,
        themeSelect, botEmoji, showFinanceiro,
        showBoletim,
        showValidador, showPortalAluno, showInteressados, showTodasParcelas, widgetPosition, widgetText, saveBtn,
        document.getElementById('waRefreshBtn'), document.getElementById('waDisconnectBtn')
    ];
    fields.forEach(field => {
        if (field) field.disabled = disabled;
    });
    document.querySelectorAll('.school-cadastro-input, .school-whatsapp-input, .btn-remove-school, .btn-test-school-token').forEach(el => {
        el.disabled = disabled;
    });
}

// Função para formatar máscara de telefone
function formatPhone(value) {
    if (!value) return '';
    const clean = String(value).replace(/\D/g, '');
    if (!clean) return '';

    if (clean.startsWith('55') && clean.length > 2) {
        const ddi = '55';
        const rest = clean.substring(2);
        if (rest.length <= 2) {
            return `+${ddi} (${rest}`;
        } else if (rest.length <= 6) {
            return `+${ddi} (${rest.substring(0, 2)}) ${rest.substring(2)}`;
        } else if (rest.length <= 10) {
            return `+${ddi} (${rest.substring(0, 2)}) ${rest.substring(2, 6)}-${rest.substring(6)}`;
        } else {
            return `+${ddi} (${rest.substring(0, 2)}) ${rest.substring(2, 7)}-${rest.substring(7, 11)}`;
        }
    } else {
        if (clean.length <= 2) {
            return clean;
        } else if (clean.length <= 6) {
            return `(${clean.substring(0, 2)}) ${clean.substring(2)}`;
        } else if (clean.length <= 10) {
            return `(${clean.substring(0, 2)}) ${clean.substring(2, 6)}-${clean.substring(6)}`;
        } else {
            return `(${clean.substring(0, 2)}) ${clean.substring(2, 7)}-${clean.substring(7, 11)}`;
        }
    }
}

/**
 * Formata CPF (<= 11 dígitos) ou CNPJ (12-14 dígitos) durante a digitação.
 */
function formatCnpjOrCpf(value) {
    if (!value) return '';
    const d = String(value).replace(/\D/g, '').slice(0, 14);
    if (!d) return '';
    if (d.length <= 11) {
        if (d.length <= 3) return d;
        if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
        if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
        return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
    }
    if (d.length <= 12) {
        return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
    }
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

/**
 * Aplica máscara de entrada preservando a posição do cursor.
 */
function attachMaskedInput(inputEl, formatter) {
    if (!inputEl) return;
    inputEl.addEventListener('input', (e) => {
        const start = e.target.selectionStart;
        const originalLen = e.target.value.length;
        const formatted = formatter(e.target.value);
        e.target.value = formatted;
        const newLen = formatted.length;
        if (typeof start === 'number') {
            const nextPos = Math.max(0, start + (newLen - originalLen));
            e.target.selectionStart = e.target.selectionEnd = nextPos;
        }
    });
}

function updateHeaderTitle() {
    const headerTitle = document.getElementById('adminTitleHeader');
    if (!headerTitle) return;

    if (schoolsData.length >= 2) {
        const fName = (franchiseNameInput && franchiseNameInput.value.trim()) || suggestTwoWords(schoolsData);
        headerTitle.textContent = fName
            ? `Painel de Configuração do DKChatBot - Franquia ${fName}`
            : 'Painel de Configuração do DKChatBot';
    } else if (schoolsData.length === 1) {
        const unitName = schoolsData[0].nome_fantasia || primarySchoolInfo.nome_fantasia;
        if (primarySchoolInfo.id_atendimento && unitName) {
            headerTitle.textContent = `Painel de Configuração do DKChatBot - Escola ${primarySchoolInfo.id_atendimento} (${unitName})`;
        } else if (unitName) {
            headerTitle.textContent = `Painel de Configuração do DKChatBot - ${unitName}`;
        }
    } else if (primarySchoolInfo.id_atendimento && primarySchoolInfo.nome_fantasia) {
        headerTitle.textContent = `Painel de Configuração do DKChatBot - Escola ${primarySchoolInfo.id_atendimento} (${primarySchoolInfo.nome_fantasia})`;
    }
}

function renderSchoolsSection(options = {}) {
    if (schoolsCountBadge) {
        schoolsCountBadge.textContent = String(schoolsData.length);
    }

    if (franchiseModeBadge) {
        franchiseModeBadge.style.display = schoolsData.length >= 2 ? 'inline-flex' : 'none';
    }

    if (schoolsToolbar) {
        schoolsToolbar.style.display = schoolsData.length > 0 ? 'flex' : 'none';
    }

    // Exibe o campo Nome da Franquia apenas quando há 2 ou mais escolas
    if (franchiseNameGroup && franchiseNameInput) {
        if (schoolsData.length >= 2) {
            franchiseNameGroup.style.display = 'flex';
            const serverName = options.nome_franquia !== undefined ? options.nome_franquia : null;
            const suggested = options.suggested_nome_franquia || suggestTwoWords(schoolsData);
            if (!franchiseNameInput.value.trim()) {
                franchiseNameInput.value = (serverName && serverName.trim()) || suggested;
            }
        } else {
            franchiseNameGroup.style.display = 'none';
            franchiseNameInput.value = '';
        }
    }

    renderSchoolsListOnly();
    updateHeaderTitle();
}

function applySchoolHealthToCard(card, health) {
    if (!card) return;
    const state = health || { status: 'unknown', message: 'Conexão ainda não verificada' };
    const badge = card.querySelector('.school-health-badge');
    const testBtn = card.querySelector('.btn-test-school-token');

    card.classList.toggle('school-card-invalid', state.status === 'invalid');

    if (badge) {
        badge.classList.remove('checking', 'valid', 'invalid');
        if (state.status === 'checking') {
            badge.classList.add('checking');
            badge.textContent = '⏳ Testando...';
        } else if (state.status === 'valid') {
            badge.classList.add('valid');
            badge.textContent = '🟢 Token válido';
        } else if (state.status === 'invalid') {
            badge.classList.add('invalid');
            badge.textContent = state.healthStatus === 'missing_permissions' ? '⚠️ Sem permissão' : '⚪ Token inválido';
        } else {
            badge.textContent = '⚪ Não verificado';
        }
        badge.title = state.message || '';
    }

    if (testBtn) {
        testBtn.disabled = state.status === 'checking';
        testBtn.textContent = state.status === 'checking' ? '⏳ Testando...' : '🔌 Testar Token';
    }
}

function updateSchoolCardHealthDom(schoolId) {
    if (!schoolsListEl) return;
    const card = schoolsListEl.querySelector(`.school-item-card[data-school-id="${String(schoolId)}"]`);
    if (!card) return;
    applySchoolHealthToCard(card, schoolHealthState.get(String(schoolId)));
}

async function testSingleSchoolToken(schoolId) {
    if (!hash) return;
    const key = String(schoolId);
    schoolHealthState.set(key, { status: 'checking', message: 'Testando conexão e token...' });
    updateSchoolCardHealthDom(key);

    try {
        const res = await fetch(`/api/config/escolas/${encodeURIComponent(key)}/test`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ hash })
        });
        if (handleAuthFailure(res)) return;
        const data = await res.json();
        const isValid = Boolean(res.ok && data.valid);
        schoolHealthState.set(key, {
            status: isValid ? 'valid' : 'invalid',
            healthStatus: data.status || '',
            message: data.message || data.error || (isValid ? 'Conexão e token válidos.' : 'Token inválido ou escola sem conexão.')
        });
    } catch (err) {
        schoolHealthState.set(key, {
            status: 'invalid',
            message: 'Erro de comunicação ao testar o token.'
        });
    }
    updateSchoolCardHealthDom(key);
}

async function checkAllSchoolsHealth() {
    if (!hash || schoolsData.length === 0) return;

    schoolsData.forEach(s => {
        const key = String(s.id);
        schoolHealthState.set(key, { status: 'checking', message: 'Verificando conexão...' });
        updateSchoolCardHealthDom(key);
    });

    try {
        const res = await fetch(`/api/config/escolas/health?i=${encodeURIComponent(hash)}`);
        if (handleAuthFailure(res)) return;
        const data = await res.json();
        if (!res.ok || !data.success || !data.results) {
            throw new Error((data && data.error) || 'Falha ao verificar conexões.');
        }

        schoolsData.forEach(s => {
            const key = String(s.id);
            const itemRes = data.results[key];
            if (!itemRes) return;
            schoolHealthState.set(key, {
                status: itemRes.valid ? 'valid' : 'invalid',
                healthStatus: itemRes.status || '',
                message: itemRes.message || (itemRes.valid ? 'Conexão e token válidos.' : 'Token inválido ou sem conexão.')
            });
            updateSchoolCardHealthDom(key);
        });
    } catch (err) {
        schoolsData.forEach(s => {
            const key = String(s.id);
            schoolHealthState.set(key, {
                status: 'invalid',
                message: err.message || 'Erro ao verificar saúde da API.'
            });
            updateSchoolCardHealthDom(key);
        });
    }
}

function renderSchoolsListOnly() {
    if (!schoolsListEl) return;
    schoolsListEl.innerHTML = '';

    const normalizedFilter = (schoolFilterQuery || '').trim().toLowerCase();
    const indexedSchools = schoolsData.map((school, idx) => ({ school, orderIndex: idx + 1 }));
    const filteredSchools = !normalizedFilter
        ? indexedSchools
        : indexedSchools.filter(({ school }) => {
            const unitId = String(school.id_atendimento_vinculado || school.codigo_empresa || '').toLowerCase();
            const unitName = String(school.nome_fantasia || '').toLowerCase();
            const tokenStr = String(school.masked_token || '').toLowerCase();
            return unitId.includes(normalizedFilter) || unitName.includes(normalizedFilter) || tokenStr.includes(normalizedFilter);
        });

    if (schoolsFilterCount) {
        schoolsFilterCount.textContent = `${filteredSchools.length} de ${schoolsData.length} unidade(s)`;
    }

    if (schoolsData.length === 0) {
        schoolsListEl.innerHTML = `
            <div class="schools-empty-state">
                Nenhuma escola adicionada ainda.<br>
                Clique em <strong>+ Escola</strong> acima e cole primeiro o Token da API DKSOFT desta escola.
            </div>
        `;
        return;
    }

    if (filteredSchools.length === 0) {
        schoolsListEl.innerHTML = `
            <div class="schools-empty-state">
                Nenhuma escola encontrada para "<strong>${escapeHtml(schoolFilterQuery)}</strong>".
            </div>
        `;
        return;
    }

    filteredSchools.forEach(({ school, orderIndex }) => {
        const card = document.createElement('div');
        card.className = 'school-item-card';
        card.dataset.schoolId = String(school.id);

        const cadastroInputId = `schoolCadastro_${school.id}`;
        const whatsappInputId = `schoolWhatsapp_${school.id}`;
        const isAutoLink = isAutoDksoftLink(school.cadastro_interessados_link);
        const isExpanded = expandedLinkIds.has(String(school.id));
        const unitId = String(school.id_atendimento_vinculado || school.codigo_empresa || '').trim();
        const rawName = school.nome_fantasia || 'Escola';
        const displayTitle = unitId ? `${unitId} - ${rawName}` : rawName;

        card.innerHTML = `
            <div class="school-row-identity">
                <div class="school-identity-main">
                    <span class="school-order-badge">${orderIndex}º</span>
                    <div class="school-item-title-wrap">
                        <span class="school-item-name">🏢 ${escapeHtml(displayTitle)}</span>
                        <span class="school-token-pill" title="Token validado na API DKSOFT">🔑 ${escapeHtml(school.masked_token || maskToken(school.api_token))}</span>
                    </div>
                </div>
                <div class="school-identity-health">
                    <span class="school-health-badge">⚪ Não verificado</span>
                    <button type="button" class="btn-test-school-token" title="Testar conexão e validade do token desta escola">🔌 Testar Token</button>
                </div>
            </div>
            <div class="school-item-fields">
                <div class="school-sub-field">
                    <label for="${whatsappInputId}">WhatsApp de Atendimento (Opcional)</label>
                    <input type="text" id="${whatsappInputId}" class="school-whatsapp-input" placeholder="Ex: (11) 99999-9999">
                </div>
                <div class="school-sub-field">
                    <label>Link de Cadastro de Interessados</label>
                    <div class="school-link-summary">
                        <span class="school-link-badge ${isAutoLink ? '' : 'custom'}">${isAutoLink ? '✅ Automático DKSoft' : '🔗 Link personalizado'}</span>
                        <div class="school-link-actions">
                            <button type="button" class="btn-copy-small btn-toggle-link-edit">${isExpanded ? 'Fechar' : '✏️ Alterar'}</button>
                            <button type="button" class="btn-copy-small" onclick="copyInputText('${cadastroInputId}', this)">📋 Copiar</button>
                        </div>
                    </div>
                    <div class="school-cadastro-editor ${isExpanded ? 'open' : ''}">
                        <input type="text" id="${cadastroInputId}" class="school-cadastro-input" placeholder="Automático do DKSoft se vazio">
                        <small style="font-size: 11px; color: var(--text-secondary);">Deixe em branco e salve para restaurar o link padrão do DKSoft.</small>
                    </div>
                </div>
            </div>
            <div class="school-row-actions">
                <button type="button" class="btn-remove-school" title="Excluir escola da lista">🗑️ Excluir</button>
            </div>
        `;

        const cadastroInput = card.querySelector('.school-cadastro-input');
        const whatsappInput = card.querySelector('.school-whatsapp-input');
        const removeBtn = card.querySelector('.btn-remove-school');
        const testTokenBtn = card.querySelector('.btn-test-school-token');
        const toggleLinkBtn = card.querySelector('.btn-toggle-link-edit');
        const linkEditor = card.querySelector('.school-cadastro-editor');
        const linkBadge = card.querySelector('.school-link-badge');

        cadastroInput.value = school.cadastro_interessados_link || '';
        whatsappInput.value = formatPhone(school.atendimento_numero || '');

        testTokenBtn.addEventListener('click', () => {
            testSingleSchoolToken(school.id);
        });

        toggleLinkBtn.addEventListener('click', () => {
            const nowOpen = linkEditor.classList.toggle('open');
            if (nowOpen) {
                expandedLinkIds.add(String(school.id));
                toggleLinkBtn.textContent = 'Fechar';
                cadastroInput.focus();
            } else {
                expandedLinkIds.delete(String(school.id));
                toggleLinkBtn.textContent = '✏️ Alterar';
            }
        });

        cadastroInput.addEventListener('input', (e) => {
            school.cadastro_interessados_link = e.target.value;
            const auto = isAutoDksoftLink(e.target.value);
            linkBadge.textContent = auto ? '✅ Automático DKSoft' : '🔗 Link personalizado';
            linkBadge.classList.toggle('custom', !auto);
            markDirty(true);
        });

        whatsappInput.addEventListener('input', (e) => {
            const start = e.target.selectionStart;
            const originalLen = e.target.value.length;
            const formatted = formatPhone(e.target.value);
            e.target.value = formatted;
            const newLen = formatted.length;
            if (typeof start === 'number') {
                const nextPos = Math.max(0, start + (newLen - originalLen));
                e.target.selectionStart = e.target.selectionEnd = nextPos;
            }
            school.atendimento_numero = formatted.replace(/\D/g, '');
            markDirty(true);
        });

        removeBtn.addEventListener('click', () => {
            confirmRemoveSchool(school.id, displayTitle);
        });

        applySchoolHealthToCard(card, schoolHealthState.get(String(school.id)));
        schoolsListEl.appendChild(card);
    });
}

// Preserva edições não salvas em memória quando a lista de escolas é recarregada após + Escola ou Excluir
function mergeServerSchoolsPreservingEdits(serverSchools) {
    const localEdits = new Map();
    schoolsData.forEach(s => {
        localEdits.set(String(s.id), {
            cadastro_interessados_link: s.cadastro_interessados_link,
            atendimento_numero: s.atendimento_numero
        });
    });

    schoolsData = (Array.isArray(serverSchools) ? serverSchools : []).map(s => {
        const edited = localEdits.get(String(s.id));
        if (edited) {
            return {
                ...s,
                cadastro_interessados_link: edited.cadastro_interessados_link,
                atendimento_numero: edited.atendimento_numero
            };
        }
        return { ...s };
    });
}

// Carrega as configuracoes atuais do servidor
async function loadConfig() {
    disableConfigFields(false);

    try {
        const response = await fetch('/api/config');
        if (handleAuthFailure(response)) return;
        if (response.status === 404) {
            window.location.href = '/404.html';
            return;
        }
        if (response.status === 403) {
            const errData = await response.json().catch(() => ({}));
            localStorage.removeItem('school_hash');
            if (errData.error === 'FORBIDDEN') {
                redirectToLogin();
                return;
            }
            showCustomModal({
                title: 'Atenção',
                message: errData.message || 'Não foi possível entrar. Entre em contato com o suporte.',
                icon: '🔒',
                onConfirm: () => {
                    window.location.href = window.location.pathname;
                }
            });
            return;
        }
        if (!response.ok) {
            throw new Error(`Erro ao carregar configurações (${response.status})`);
        }
        const config = await response.json();
        hash = config.hash || '';

        primarySchoolInfo = {
            id_atendimento: config.id_atendimento || '',
            nome_fantasia: config.nome_fantasia || '',
            cnpj: config.cnpj || ''
        };

        schoolsData = Array.isArray(config.schools) ? config.schools.map(s => ({ ...s })) : [];
        schoolFilterQuery = '';
        if (schoolSearchInput) schoolSearchInput.value = '';
        if (franchiseNameInput) {
            franchiseNameInput.value = config.nome_franquia || '';
        }
        renderSchoolsSection({
            nome_franquia: config.nome_franquia,
            suggested_nome_franquia: config.suggested_nome_franquia
        });

        if (themeSelect) themeSelect.value = config.theme || 'indigo';
        if (botEmoji) botEmoji.value = config.emoji || '🤖';
        
        if (showFinanceiro) showFinanceiro.checked = config.show_financeiro !== false;
        if (showBoletim) showBoletim.checked = config.show_boletim !== false;
        if (showValidador) showValidador.checked = config.show_validador !== false;
        if (showPortalAluno) showPortalAluno.checked = config.show_plataforma !== false;
        if (showInteressados) showInteressados.checked = config.show_interessados !== false;
        if (showTodasParcelas) showTodasParcelas.checked = config.show_todas_parcelas !== false;

        if (widgetPosition) widgetPosition.value = config.widget_position || 'right';
        if (widgetText) widgetText.value = config.widget_text || 'Posso ajudar?';

        if (themeSelect) applyTheme(themeSelect.value);
        updateWidgetPreview();
        markDirty(false);

        // Atualiza a visualização do chat em nova aba (equivalente ao antigo Voltar ao Chat)
        if (widgetTestLink && hash) {
            widgetTestLink.href = `index.html?i=${encodeURIComponent(hash)}`;
        }

        // Testa conexão e token de todas as escolas incluídas automaticamente ao abrir o painel
        checkAllSchoolsHealth();

        // Atualizar instrução de incorporação com a chave da escola
        const embedBox = document.querySelector('.code-box-embed');
        if (embedBox) {
            const hostUrl = window.location.origin;
            embedBox.textContent = `<script src="${hostUrl}/widget.js?i=${hash}"></script>`;
        }

        // Buscar informações adicionais da empresa para exibir no cabeçalho
        try {
            const infoResponse = await fetch(`/api/info?i=${hash}`);
            const infoData = await infoResponse.json();
            if (infoData.id_atendimento) primarySchoolInfo.id_atendimento = infoData.id_atendimento;
            if (infoData.nome_fantasia) primarySchoolInfo.nome_fantasia = infoData.nome_fantasia;
            updateHeaderTitle();
        } catch (infoErr) {
            console.error('Erro ao carregar detalhes da empresa no cabeçalho:', infoErr);
        }
    } catch (err) {
        console.error('Erro ao carregar configuracoes:', err);
        showAlert('error', 'Falha ao carregar as configurações do servidor.');
    }
}

// Modal Adicionar Escola
function openAddSchoolModal() {
    if (!addSchoolModal) return;
    if (addSchoolModalDescription) {
        if ((schoolsData || []).length === 0) {
            const principalLabel = [primarySchoolInfo.id_atendimento, primarySchoolInfo.nome_fantasia].filter(Boolean).join(' - ');
            addSchoolModalDescription.innerHTML = principalLabel
                ? `Como ainda não há tokens cadastrados, o primeiro token deve ser o da própria escola logada (<strong>${escapeHtml(principalLabel)}</strong>).`
                : 'Como ainda não há tokens cadastrados, o primeiro token deve ser o da própria escola logada no painel.';
        } else {
            addSchoolModalDescription.textContent = 'Cole o Token da API DKSOFT da escola. A conexão e as permissões necessárias serão validadas automaticamente ao adicionar.';
        }
    }
    if (newSchoolToken) newSchoolToken.value = '';
    if (newSchoolWhatsapp) newSchoolWhatsapp.value = '';
    if (newSchoolCadastroLink) newSchoolCadastroLink.value = '';
    if (addSchoolError) {
        addSchoolError.style.display = 'none';
        addSchoolError.textContent = '';
    }
    if (confirmAddSchoolBtn) {
        confirmAddSchoolBtn.disabled = false;
        confirmAddSchoolBtn.querySelector('span').textContent = '+ Adicionar Escola';
    }

    addSchoolModal.style.display = 'flex';
    addSchoolModal.offsetHeight;
    addSchoolModal.style.opacity = '1';
    addSchoolModal.querySelector('.modal-content').style.transform = 'scale(1)';
    if (newSchoolToken) setTimeout(() => newSchoolToken.focus(), 50);
}

function closeAddSchoolModal() {
    if (!addSchoolModal) return;
    addSchoolModal.style.opacity = '0';
    addSchoolModal.querySelector('.modal-content').style.transform = 'scale(0.9)';
    setTimeout(() => {
        addSchoolModal.style.display = 'none';
    }, 200);
}

async function handleAddSchool() {
    if (!hash) return;
    const tokenVal = newSchoolToken ? newSchoolToken.value.trim() : '';
    const whatsappVal = newSchoolWhatsapp ? newSchoolWhatsapp.value.replace(/\D/g, '') : '';
    const cadastroVal = newSchoolCadastroLink ? newSchoolCadastroLink.value.trim() : '';

    if (addSchoolError) {
        addSchoolError.style.display = 'none';
        addSchoolError.textContent = '';
    }

    if (!tokenVal) {
        if (addSchoolError) {
            addSchoolError.textContent = 'Informe o Token da API DKSOFT para validar e adicionar a escola.';
            addSchoolError.style.display = 'block';
        }
        return;
    }

    if (confirmAddSchoolBtn) {
        confirmAddSchoolBtn.disabled = true;
        confirmAddSchoolBtn.querySelector('span').textContent = 'Validando token e rotas...';
    }

    try {
        const response = await fetch('/api/config/escolas', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                hash,
                api_token: tokenVal,
                atendimento_numero: whatsappVal,
                cadastro_interessados_link: cadastroVal
            })
        });
        if (handleAuthFailure(response)) {
            closeAddSchoolModal();
            return;
        }

        const data = await response.json();

        if (confirmAddSchoolBtn) {
            confirmAddSchoolBtn.disabled = false;
            confirmAddSchoolBtn.querySelector('span').textContent = '+ Adicionar Escola';
        }

        if (!response.ok || !data.success) {
            if (addSchoolError) {
                addSchoolError.textContent = data.error || 'Não foi possível validar o token informado.';
                addSchoolError.style.display = 'block';
            }
            return;
        }

        const prevIds = new Set(schoolsData.map(s => String(s.id)));
        mergeServerSchoolsPreservingEdits(data.schools);
        schoolsData.forEach(s => {
            if (!prevIds.has(String(s.id))) {
                schoolHealthState.set(String(s.id), { status: 'valid', message: 'Conexão e token válidos.' });
            }
        });
        schoolFilterQuery = '';
        if (schoolSearchInput) schoolSearchInput.value = '';
        closeAddSchoolModal();
        renderSchoolsSection({
            nome_franquia: data.nome_franquia,
            suggested_nome_franquia: data.suggested_nome_franquia
        });
        showAlert('success', data.message || 'Escola validada e adicionada com sucesso!');
    } catch (err) {
        console.error('Erro ao adicionar escola:', err);
        if (confirmAddSchoolBtn) {
            confirmAddSchoolBtn.disabled = false;
            confirmAddSchoolBtn.querySelector('span').textContent = '+ Adicionar Escola';
        }
        if (addSchoolError) {
            addSchoolError.textContent = 'Erro de comunicação ao validar o token. Tente novamente.';
            addSchoolError.style.display = 'block';
        }
    }
}

function isPrincipalSchoolItem(school) {
    if (!school || !primarySchoolInfo) return false;
    const principalId = String(primarySchoolInfo.id_atendimento || '').trim();
    const linkedId = String(school.id_atendimento_vinculado || '').trim();
    const codeId = String(school.codigo_empresa || '').trim();
    if (principalId && (linkedId === principalId || codeId === principalId)) {
        return true;
    }
    const principalCnpj = String(primarySchoolInfo.cnpj || '').replace(/\D/g, '');
    const schoolCnpj = String(school.cnpj || '').replace(/\D/g, '');
    return Boolean(principalCnpj && schoolCnpj && principalCnpj === schoolCnpj);
}

function closeSelectPrincipalModal() {
    if (!selectPrincipalModal) return;
    selectPrincipalModal.style.opacity = '0';
    selectPrincipalModal.querySelector('.modal-content').style.transform = 'scale(0.9)';
    setTimeout(() => {
        selectPrincipalModal.style.display = 'none';
    }, 200);
}

async function executeRemoveSchool(schoolId, newPrincipalRowId = null) {
    try {
        let url = `/api/config/escolas/${encodeURIComponent(schoolId)}?i=${encodeURIComponent(hash)}`;
        if (newPrincipalRowId) {
            url += `&newPrincipalRowId=${encodeURIComponent(newPrincipalRowId)}`;
        }
        const response = await fetch(url, { method: 'DELETE' });
        if (handleAuthFailure(response)) return;
        const data = await response.json();
        if (!response.ok || !data.success) {
            showAlert('error', data.error || 'Falha ao excluir a escola.');
            return;
        }

        if (data.principalChanged && data.newPrincipalHash) {
            hash = data.newPrincipalHash;
            expandedLinkIds.clear();
            schoolHealthState.clear();
            await loadConfig();
            if (typeof checkWhatsAppStatus === 'function') {
                checkWhatsAppStatus();
            }
            showAlert('success', data.message || 'Escola removida e nova escola principal definida.');
            return;
        }

        expandedLinkIds.delete(String(schoolId));
        schoolHealthState.delete(String(schoolId));
        mergeServerSchoolsPreservingEdits(data.schools);
        renderSchoolsSection({
            nome_franquia: data.nome_franquia,
            suggested_nome_franquia: data.suggested_nome_franquia
        });
        showAlert('success', data.message || 'Escola removida da lista.');
    } catch (err) {
        console.error('Erro ao excluir escola:', err);
        showAlert('error', 'Erro de comunicação ao excluir a escola.');
    }
}

let pendingPrincipalRemovalSchoolId = null;

function openSelectPrincipalModal(schoolId, schoolName, otherSchools) {
    if (!selectPrincipalModal || !newPrincipalSelect || !confirmSelectPrincipalBtn) {
        return;
    }

    pendingPrincipalRemovalSchoolId = schoolId;

    if (selectPrincipalDescription) {
        selectPrincipalDescription.innerHTML = `Você está excluindo o token da escola principal atual (<strong>${escapeHtml(schoolName || 'Principal')}</strong>). Escolha outra escola da lista para se tornar a nova escola principal:`;
    }

    newPrincipalSelect.innerHTML = '';
    otherSchools.forEach(s => {
        const opt = document.createElement('option');
        opt.value = String(s.id);
        const uid = String(s.id_atendimento_vinculado || s.codigo_empresa || '').trim();
        const sName = s.nome_fantasia || 'Escola';
        opt.textContent = uid ? `${uid} - ${sName}` : sName;
        newPrincipalSelect.appendChild(opt);
    });

    confirmSelectPrincipalBtn.disabled = false;
    confirmSelectPrincipalBtn.querySelector('span').textContent = 'Excluir e Transferir';

    selectPrincipalModal.style.display = 'flex';
    selectPrincipalModal.offsetHeight;
    selectPrincipalModal.style.opacity = '1';
    selectPrincipalModal.querySelector('.modal-content').style.transform = 'scale(1)';
}

function confirmRemoveSchool(schoolId, schoolName) {
    const targetSchool = (schoolsData || []).find(s => String(s.id) === String(schoolId));
    const otherSchools = (schoolsData || []).filter(s => String(s.id) !== String(schoolId));

    if (isPrincipalSchoolItem(targetSchool) && otherSchools.length > 0) {
        openSelectPrincipalModal(schoolId, schoolName, otherSchools);
        return;
    }

    showCustomModal({
        title: 'Excluir Escola',
        message: `Deseja realmente excluir <strong>${escapeHtml(schoolName || 'esta escola')}</strong> da lista?`,
        icon: '🗑️',
        isConfirm: true,
        confirmText: 'Sim, Excluir',
        cancelText: 'Cancelar',
        onConfirm: () => executeRemoveSchool(schoolId)
    });
}

// Exibe o modal customizado de alerta ou confirmação
let customModalCloseTimer = null;
function showCustomModal({ title, message, icon = '⚠️', isConfirm = false, onConfirm, onCancel, confirmText, cancelText, confirmBg, confirmBorder }) {
    if (customModalCloseTimer) {
        clearTimeout(customModalCloseTimer);
        customModalCloseTimer = null;
    }
    const modal = document.getElementById('customModal');
    const mTitle = document.getElementById('modalTitle');
    const mBody = document.getElementById('modalBody');
    const mIcon = document.getElementById('modalIcon');
    const btnCancel = document.getElementById('modalCancelBtn');
    const btnConfirm = document.getElementById('modalConfirmBtn');

    mTitle.textContent = title || 'Atenção';
    mBody.innerHTML = message || '';
    mIcon.textContent = icon;

    if (isConfirm) {
        btnCancel.style.display = 'inline-block';
        btnCancel.textContent = cancelText || 'Cancelar';
        btnConfirm.textContent = confirmText || 'Sim, Desconectar';
        btnConfirm.style.background = confirmBg || '#ef4444';
        btnConfirm.style.borderColor = confirmBorder || '#ef4444';
        btnConfirm.style.color = '#ffffff';
    } else {
        btnCancel.style.display = 'none';
        btnConfirm.textContent = confirmText || 'OK';
        btnConfirm.style.background = confirmBg || '#4f46e5';
        btnConfirm.style.borderColor = confirmBorder || '#4f46e5';
        btnConfirm.style.color = '#ffffff';
    }

    modal.style.display = 'flex';
    modal.offsetHeight; // Força reflow
    modal.style.opacity = '1';
    modal.querySelector('.modal-content').style.transform = 'scale(1)';

    const newBtnConfirm = btnConfirm.cloneNode(true);
    const newBtnCancel = btnCancel.cloneNode(true);
    btnConfirm.parentNode.replaceChild(newBtnConfirm, btnConfirm);
    btnCancel.parentNode.replaceChild(newBtnCancel, btnCancel);

    const closeModal = () => {
        if (customModalCloseTimer) {
            clearTimeout(customModalCloseTimer);
        }
        modal.style.opacity = '0';
        modal.querySelector('.modal-content').style.transform = 'scale(0.9)';
        customModalCloseTimer = setTimeout(() => {
            modal.style.display = 'none';
            customModalCloseTimer = null;
        }, 200);
    };

    newBtnConfirm.addEventListener('click', () => {
        closeModal();
        if (onConfirm) onConfirm();
    });

    newBtnCancel.addEventListener('click', () => {
        closeModal();
        if (onCancel) onCancel();
    });
}

// Exibe alertas na tela redirecionando para o modal customizado
function showAlert(type, message) {
    if (type === 'success') {
        showCustomModal({ title: 'Sucesso', message, icon: '🎉' });
    } else {
        showCustomModal({ title: 'Erro', message, icon: '❌' });
    }
}

// Bloqueia ou desbloqueia botoes de acao
function setButtonsState(disabled, textSave = '💾 Salvar Configurações') {
    if (saveBtn) {
        saveBtn.disabled = disabled;
        const span = saveBtn.querySelector('span');
        if (span) span.textContent = textSave;
    }
}

// Valida a escola na base central MySQL (Login/Entrada)
async function validateSchool() {
    const idVal = loginSchoolId.value.trim();
    const cnpjVal = loginSchoolCnpj.value.trim();
    
    if (!idVal || !cnpjVal) {
        showAlert('error', 'Preencha o ID da escola e o CNPJ para validar.');
        return;
    }
    
    loginValidateBtn.disabled = true;
    loginValidateBtn.querySelector('span').textContent = 'Validando...';
    
    try {
        const response = await fetch('/api/escola/validar', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ id_atendimento: idVal, cnpj: cnpjVal })
        });
        
        const data = await response.json();
        
        loginValidateBtn.disabled = false;
        loginValidateBtn.querySelector('span').textContent = '🚪 Acessar';
        
        if (data.success) {
            showCustomModal({
                title: 'Sucesso',
                message: `Escola Encontrada!<br>ID: ${escapeHtml(data.id_atendimento)}<br>Nome Fantasia: ${escapeHtml(data.nome_fantasia)}`,
                icon: '🎉',
                onConfirm: () => {
                    setupPageFlow();
                }
            });
        } else {
            showAlert('error', `Atenção: ${data.error}`);
        }
    } catch (err) {
        loginValidateBtn.disabled = false;
        loginValidateBtn.querySelector('span').textContent = '🚪 Acessar';
        console.error('Erro ao validar escola:', err);
        showAlert('error', 'Erro de comunicação ao validar a escola. Tente novamente.');
    }
}

// Salva as configuracoes no banco central
async function saveConfig() {
    if (!hash) return;
    
    // Validar se ao menos 1 checkbox esta marcado
    if (!showFinanceiro.checked && !showBoletim.checked && !showValidador.checked && !showPortalAluno.checked && !showInteressados.checked) {
        showAlert('error', 'Selecione pelo menos uma opção para ser exibida no chatbot.');
        return;
    }

    if (schoolsData.length >= 2 && franchiseNameInput) {
        const trimmedName = franchiseNameInput.value.trim();
        if (!trimmedName) {
            showAlert('error', 'Preencha o Nome da Franquia para exibir no chatbot.');
            franchiseNameInput.focus();
            return;
        }
        if (trimmedName.length > 20) {
            showAlert('error', 'O Nome da Franquia deve ter no máximo 20 caracteres.');
            franchiseNameInput.focus();
            return;
        }
    }

    setButtonsState(true, 'Salvando...');

    const configData = {
        hash: hash,
        nome_franquia: schoolsData.length >= 2 && franchiseNameInput ? franchiseNameInput.value.trim().slice(0, 20) : '',
        schools: schoolsData.map(s => ({
            id: s.id,
            cadastro_interessados_link: (s.cadastro_interessados_link || '').trim(),
            atendimento_numero: (s.atendimento_numero || '').replace(/\D/g, '')
        })),
        validador_certificado_link: 'https://suportedksoft.com.br/certificado/',
        theme: themeSelect ? themeSelect.value : 'indigo',
        emoji: botEmoji ? botEmoji.value : '🤖',
        show_financeiro: showFinanceiro ? showFinanceiro.checked : true,
        show_boletim: showBoletim ? showBoletim.checked : true,
        show_validador: showValidador ? showValidador.checked : true,
        show_plataforma: showPortalAluno ? showPortalAluno.checked : true,
        show_interessados: showInteressados ? showInteressados.checked : true,
        show_todas_parcelas: showTodasParcelas ? showTodasParcelas.checked : true,
        widget_position: widgetPosition ? widgetPosition.value : 'right',
        widget_text: widgetText ? widgetText.value : 'Posso ajudar?'
    };
    
    try {
        const response = await fetch('/api/config', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(configData)
        });
        if (handleAuthFailure(response)) {
            setButtonsState(false, '💾 Salvar Configurações');
            return;
        }
        
        const data = await response.json();
        setButtonsState(false, '💾 Salvar Configurações');
        
        if (data.success) {
            if (Array.isArray(data.schools)) {
                schoolsData = data.schools.map(s => ({ ...s }));
                renderSchoolsSection({
                    nome_franquia: data.nome_franquia,
                    suggested_nome_franquia: data.suggested_nome_franquia
                });
            }
            markDirty(false);
            showAlert('success', 'Configurações salvas com sucesso!');
        } else {
            showAlert('error', `Falha ao salvar: ${data.error || 'Erro desconhecido.'}`);
        }
    } catch (err) {
        setButtonsState(false, '💾 Salvar Configurações');
        console.error('Erro ao salvar configuracoes:', err);
        showAlert('error', 'Ocorreu um erro ao tentar enviar as configurações. Tente novamente.');
    }
}

// Event Listeners - Login Section
if (loginValidateBtn) {
    loginValidateBtn.addEventListener('click', validateSchool);
}

// Event Listeners - Config Section
if (saveBtn) saveBtn.addEventListener('click', saveConfig);
if (schoolSearchInput) {
    schoolSearchInput.addEventListener('input', (e) => {
        schoolFilterQuery = e.target.value || '';
        renderSchoolsListOnly();
    });
}
if (themeSelect) {
    themeSelect.addEventListener('change', (e) => {
        applyTheme(e.target.value);
        updateWidgetPreview();
        markDirty(true);
    });
}
if (addSchoolBtn) {
    addSchoolBtn.addEventListener('click', openAddSchoolModal);
}
if (cancelAddSchoolBtn) {
    cancelAddSchoolBtn.addEventListener('click', closeAddSchoolModal);
}
if (closeAddSchoolModalX) {
    closeAddSchoolModalX.addEventListener('click', closeAddSchoolModal);
}
if (addSchoolForm) {
    addSchoolForm.addEventListener('submit', handleAddSchool);
}
if (franchiseNameInput) {
    franchiseNameInput.addEventListener('input', () => {
        updateHeaderTitle();
        markDirty(true);
    });
}
[showFinanceiro, showBoletim, showValidador, showPortalAluno, showInteressados, showTodasParcelas].forEach(cb => {
    if (cb) cb.addEventListener('change', () => markDirty(true));
});
if (widgetPosition) {
    widgetPosition.addEventListener('change', () => {
        updateWidgetPreview();
        markDirty(true);
    });
}
if (widgetText) {
    widgetText.addEventListener('input', () => {
        updateWidgetPreview();
        markDirty(true);
    });
}
attachMaskedInput(newSchoolWhatsapp, formatPhone);
attachMaskedInput(loginSchoolCnpj, formatCnpjOrCpf);
if (addSchoolModal) {
    addSchoolModal.addEventListener('click', (e) => {
        if (e.target === e.currentTarget) {
            closeAddSchoolModal();
        }
    });
}
if (cancelSelectPrincipalBtn) {
    cancelSelectPrincipalBtn.addEventListener('click', () => {
        pendingPrincipalRemovalSchoolId = null;
        closeSelectPrincipalModal();
    });
}
if (closeSelectPrincipalModalX) {
    closeSelectPrincipalModalX.addEventListener('click', () => {
        pendingPrincipalRemovalSchoolId = null;
        closeSelectPrincipalModal();
    });
}
if (confirmSelectPrincipalBtn) {
    confirmSelectPrincipalBtn.addEventListener('click', async () => {
        if (!pendingPrincipalRemovalSchoolId || !newPrincipalSelect) return;
        const chosenRowId = newPrincipalSelect.value;
        if (!chosenRowId) {
            showAlert('error', 'Selecione outra escola para se tornar a principal.');
            return;
        }
        const targetSchoolId = pendingPrincipalRemovalSchoolId;
        confirmSelectPrincipalBtn.disabled = true;
        confirmSelectPrincipalBtn.querySelector('span').textContent = 'Transferindo...';
        await executeRemoveSchool(targetSchoolId, chosenRowId);
        pendingPrincipalRemovalSchoolId = null;
        confirmSelectPrincipalBtn.disabled = false;
        confirmSelectPrincipalBtn.querySelector('span').textContent = 'Excluir e Transferir';
        closeSelectPrincipalModal();
    });
}
if (selectPrincipalModal) {
    selectPrincipalModal.addEventListener('click', (e) => {
        if (e.target === e.currentTarget) {
            pendingPrincipalRemovalSchoolId = null;
            closeSelectPrincipalModal();
        }
    });
}

// Botão de Copiar Código do Widget
const copyWidgetCodeBtn = document.getElementById('copyWidgetCodeBtn');
if (copyWidgetCodeBtn) {
    copyWidgetCodeBtn.addEventListener('click', () => {
        const embedBox = document.querySelector('.code-box-embed');
        if (embedBox) {
            copyTextToClipboard(embedBox.textContent.trim()).then(() => {
                const originalHtml = copyWidgetCodeBtn.innerHTML;
                copyWidgetCodeBtn.innerHTML = '<span>✅ Copiado!</span>';
                copyWidgetCodeBtn.classList.add('btn-success-feedback');
                setTimeout(() => {
                    copyWidgetCodeBtn.innerHTML = originalHtml;
                    copyWidgetCodeBtn.classList.remove('btn-success-feedback');
                }, 2000);
            }).catch(err => {
                console.error('Erro ao copiar código:', err);
                showAlert('error', 'Falha ao copiar o código.');
            });
        }
    });
}

// Lógica de abertura/fechamento do seletor de Emojis
const emojiPicker = document.getElementById('emojiPicker');

botEmoji.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!hash) return;
    emojiPicker.style.display = emojiPicker.style.display === 'none' ? 'grid' : 'none';
});

document.querySelectorAll('.emoji-option').forEach(option => {
    option.addEventListener('click', () => {
        botEmoji.value = option.textContent;
        emojiPicker.style.display = 'none';
        updateWidgetPreview();
        markDirty(true);
    });
});

document.addEventListener('click', (e) => {
    if (emojiPicker && !botEmoji.contains(e.target) && !emojiPicker.contains(e.target)) {
        emojiPicker.style.display = 'none';
    }
});

// --- WHATSAPP INTEGRAÇÃO NO FRONT ---
const waStatusText = document.getElementById('waStatusText');
const waQrContainer = document.getElementById('waQrContainer');
const waQrImage = document.getElementById('waQrImage');
const waPairingCodeContainer = document.getElementById('waPairingCodeContainer');
const waPairingCodeText = document.getElementById('waPairingCodeText');
const waCopyPairingCodeBtn = document.getElementById('waCopyPairingCodeBtn');
const waCancelPairingBtn = document.getElementById('waCancelPairingBtn');
const waIconContainer = document.getElementById('waIconContainer');
const waDisconnectBtn = document.getElementById('waDisconnectBtn');
const waRefreshBtn = document.getElementById('waRefreshBtn');
const waActivateBtn = document.getElementById('waActivateBtn');
const waMobilePairWrap = document.getElementById('waMobilePairWrap');
const waPairPhoneInput = document.getElementById('waPairPhoneInput');
const waPairBtn = document.getElementById('waPairBtn');

attachMaskedInput(waPairPhoneInput, formatPhone);

function setMobilePairVisible(visible) {
    if (!waMobilePairWrap) return;
    waMobilePairWrap.classList.toggle('visible', Boolean(visible));
    waMobilePairWrap.style.display = visible ? 'flex' : 'none';
}

async function checkWhatsAppStatus() {
    if (!hash) return;
    try {
        const response = await fetch(`/api/whatsapp/status?i=${encodeURIComponent(hash)}`);
        if (handleAuthFailure(response)) return;
        const data = await response.json();
        
        if (data.status === 'INITIALIZING') {
            if (waStatusText) {
                waStatusText.textContent = 'Inicializando WhatsApp...';
                waStatusText.style.color = 'var(--text-primary)';
            }
            if (waQrContainer) waQrContainer.style.display = 'none';
            if (waPairingCodeContainer) waPairingCodeContainer.style.display = 'none';
            if (waIconContainer) {
                waIconContainer.style.display = 'block';
                waIconContainer.textContent = '⏳';
            }
            if (waDisconnectBtn) waDisconnectBtn.style.display = 'none';
            if (waActivateBtn) waActivateBtn.style.display = 'none';
            setMobilePairVisible(false);
        } else if (data.status === 'PAIRING_READY') {
            if (waStatusText) {
                waStatusText.textContent = 'Digite o código abaixo no WhatsApp do seu celular';
                waStatusText.style.color = '#d97706'; // amber
            }
            if (waQrContainer) waQrContainer.style.display = 'none';
            if (data.pairingCode) {
                if (waPairingCodeText) waPairingCodeText.textContent = data.pairingCode;
                if (waPairingCodeContainer) waPairingCodeContainer.style.display = 'flex';
                if (waIconContainer) waIconContainer.style.display = 'none';
            } else {
                if (waPairingCodeContainer) waPairingCodeContainer.style.display = 'none';
                if (waIconContainer) {
                    waIconContainer.style.display = 'block';
                    waIconContainer.textContent = '⏳';
                }
            }
            if (waDisconnectBtn) waDisconnectBtn.style.display = 'none';
            if (waActivateBtn) waActivateBtn.style.display = 'none';
            setMobilePairVisible(false);
        } else if (data.status === 'QR_READY') {
            if (waStatusText) {
                waStatusText.textContent = 'Aguardando leitura do QR Code... Se já conectou no celular, aguarde.';
                waStatusText.style.color = '#d97706'; // amber
            }
            if (waPairingCodeContainer) waPairingCodeContainer.style.display = 'none';
            
            if (data.qr) {
                if (waQrImage) waQrImage.src = data.qr;
                if (waQrContainer) waQrContainer.style.display = 'block';
                if (waIconContainer) waIconContainer.style.display = 'none';
            } else {
                if (waQrContainer) waQrContainer.style.display = 'none';
                if (waIconContainer) {
                    waIconContainer.style.display = 'block';
                    waIconContainer.textContent = '⏳';
                }
            }
            if (waDisconnectBtn) waDisconnectBtn.style.display = 'none';
            if (waActivateBtn) waActivateBtn.style.display = 'none';
            setMobilePairVisible(false);
        } else if (data.status === 'CONNECTED') {
            let infoText = 'WhatsApp Conectado! Chatbot ativo.';
            if (data.info && data.info.pushname) {
                infoText = `Conectado como: <strong>${escapeHtml(data.info.pushname)}</strong> (${escapeHtml(data.info.wid || '')})`;
            }
            if (waStatusText) {
                waStatusText.innerHTML = infoText;
                waStatusText.style.color = '#059669'; // green/emerald
            }
            if (waQrContainer) waQrContainer.style.display = 'none';
            if (waPairingCodeContainer) waPairingCodeContainer.style.display = 'none';
            if (waIconContainer) {
                waIconContainer.style.display = 'block';
                waIconContainer.textContent = '✅';
            }
            if (waDisconnectBtn) waDisconnectBtn.style.display = 'inline-block';
            if (waActivateBtn) waActivateBtn.style.display = 'none';
            setMobilePairVisible(false);
        } else {
            if (waStatusText) {
                waStatusText.textContent = 'Desconectado';
                waStatusText.style.color = '#ef4444'; // red
            }
            if (waQrContainer) waQrContainer.style.display = 'none';
            if (waPairingCodeContainer) waPairingCodeContainer.style.display = 'none';
            if (waIconContainer) {
                waIconContainer.style.display = 'block';
                waIconContainer.textContent = '❌';
            }
            if (waDisconnectBtn) waDisconnectBtn.style.display = 'none';
            if (waActivateBtn) waActivateBtn.style.display = 'inline-block';
            setMobilePairVisible(true);
        }
    } catch (err) {
        console.error('Erro ao verificar status do WhatsApp:', err);
    }
}

function confirmWhatsAppTerms(onAccepted) {
    showCustomModal({
        title: 'Boas Práticas e Termos de Uso',
        message: `Para garantir o bom funcionamento do seu ChatBot, atente-se às seguintes diretrizes:<br><br>
                  1. <strong>Respostas Automáticas:</strong> O assistente (bot) responderá às mensagens recebidas de forma 100% autônoma.<br>Enviar mensagens manualmente não o interromperá.<br><br>
                  2. <strong>Número Exclusivo:</strong> É altamente recomendado utilizar um chip/número exclusivo para o bot, para evitar conflito com conversas pessoais ou de atendimento humano.<br><br>
                  3. <strong>Políticas da Meta:</strong> Caso ocorra algum tipo de banimento ou restrição ao número por parte do WhatsApp (Meta), a responsabilidade e a solicitação de suporte/desbloqueio devem ser feitas diretamente à Meta.<br>Se o seu número foi restringido recentemente, o bot pode não conseguir responder mensagens por meio dele.`,
        icon: '📢',
        isConfirm: true,
        confirmText: '✅ Estou de acordo',
        cancelText: 'Cancelar',
        confirmBg: '#10b981',
        confirmBorder: '#10b981',
        onConfirm: onAccepted
    });
}

// Ativar o WhatsApp via QR Code (exibe modal de boas práticas antes de conectar)
if (waActivateBtn) {
    waActivateBtn.addEventListener('click', () => {
        if (!hash) return;
        confirmWhatsAppTerms(async () => {
            if (waStatusText) {
                waStatusText.textContent = 'Inicializando WhatsApp...';
                waStatusText.style.color = 'var(--text-primary)';
            }
            if (waQrContainer) waQrContainer.style.display = 'none';
            if (waPairingCodeContainer) waPairingCodeContainer.style.display = 'none';
            if (waIconContainer) {
                waIconContainer.style.display = 'block';
                waIconContainer.textContent = '⏳';
            }
            if (waActivateBtn) waActivateBtn.style.display = 'none';
            setMobilePairVisible(false);

            try {
                const response = await fetch(`/api/whatsapp/status?i=${encodeURIComponent(hash)}&init=true`);
                if (handleAuthFailure(response)) return;
                await response.json();
                checkWhatsAppStatus();
            } catch (err) {
                console.error('Erro ao iniciar o WhatsApp:', err);
                showCustomModal({ title: 'Erro', message: 'Falha ao iniciar o WhatsApp. Tente novamente.', icon: '❌' });
            }
        });
    });
}

// Conectar WhatsApp por código de pareamento (apenas telas menores / celular)
if (waPairBtn) {
    waPairBtn.addEventListener('click', () => {
        if (!hash) return;
        const phoneDigits = waPairPhoneInput ? waPairPhoneInput.value.replace(/\D/g, '') : '';
        if (phoneDigits.length < 10 || phoneDigits.length > 15) {
            showAlert('error', 'Informe um número de WhatsApp válido com DDD (ex: (11) 99999-9999).');
            if (waPairPhoneInput) waPairPhoneInput.focus();
            return;
        }

        confirmWhatsAppTerms(async () => {
            if (waStatusText) {
                waStatusText.textContent = 'Gerando código de pareamento...';
                waStatusText.style.color = 'var(--text-primary)';
            }
            if (waQrContainer) waQrContainer.style.display = 'none';
            if (waPairingCodeContainer) waPairingCodeContainer.style.display = 'none';
            if (waIconContainer) {
                waIconContainer.style.display = 'block';
                waIconContainer.textContent = '⏳';
            }
            if (waActivateBtn) waActivateBtn.style.display = 'none';
            setMobilePairVisible(false);

            try {
                const response = await fetch('/api/whatsapp/pair', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ hash, phone: phoneDigits })
                });
                if (handleAuthFailure(response)) return;
                const data = await response.json();
                if (!response.ok || !data.success) {
                    showAlert('error', data.error || 'Não foi possível gerar o código de pareamento.');
                }
                checkWhatsAppStatus();
            } catch (err) {
                console.error('Erro ao parear WhatsApp por código:', err);
                showAlert('error', 'Falha ao gerar o código de pareamento. Tente novamente.');
                checkWhatsAppStatus();
            }
        });
    });
}

if (waCopyPairingCodeBtn && waPairingCodeText) {
    waCopyPairingCodeBtn.addEventListener('click', () => {
        const code = (waPairingCodeText.textContent || '').trim();
        if (!code) return;
        copyTextToClipboard(code).then(() => {
            const original = waCopyPairingCodeBtn.textContent;
            waCopyPairingCodeBtn.textContent = '✅ Copiado!';
            waCopyPairingCodeBtn.classList.add('btn-success-feedback');
            setTimeout(() => {
                waCopyPairingCodeBtn.textContent = original;
                waCopyPairingCodeBtn.classList.remove('btn-success-feedback');
            }, 1800);
        }).catch(() => {
            showAlert('error', 'Não foi possível copiar o código.');
        });
    });
}

if (waCancelPairingBtn) {
    waCancelPairingBtn.addEventListener('click', async () => {
        if (!hash) return;
        try {
            const response = await fetch('/api/whatsapp/disconnect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ hash })
            });
            if (handleAuthFailure(response)) return;
            await response.json();
            checkWhatsAppStatus();
        } catch (err) {
            checkWhatsAppStatus();
        }
    });
}

// Desconectar o WhatsApp
if (waDisconnectBtn) {
    waDisconnectBtn.addEventListener('click', () => {
        if (!hash) return;
        showCustomModal({
            title: 'Desconectar WhatsApp',
            message: 'Deseja realmente desconectar este WhatsApp? Isso pausará o chatbot de responder a novas mensagens de WhatsApp.',
            icon: '⚠️',
            isConfirm: true,
            onConfirm: async () => {
                waDisconnectBtn.disabled = true;
                if (waStatusText) waStatusText.textContent = 'Desconectando...';
                try {
                    const response = await fetch('/api/whatsapp/disconnect', { 
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ hash })
                    });
                    if (handleAuthFailure(response)) {
                        waDisconnectBtn.disabled = false;
                        return;
                    }
                    await response.json();
                    waDisconnectBtn.disabled = false;
                    checkWhatsAppStatus();
                } catch (err) {
                    waDisconnectBtn.disabled = false;
                    console.error('Erro ao desconectar WhatsApp:', err);
                    showCustomModal({ title: 'Erro', message: 'Falha ao desconectar o WhatsApp. Tente novamente.', icon: '❌' });
                }
            }
        });
    });
}

// Atualizar status manualmente com cooldown de 60 segundos
if (waRefreshBtn) {
    waRefreshBtn.addEventListener('click', async () => {
        const span = waRefreshBtn.querySelector('span') || waRefreshBtn;
        const originalText = span.innerHTML;
        
        waRefreshBtn.disabled = true;
        span.innerHTML = '⏳ Atualizando...';
        
        await checkWhatsAppStatus();
        
        let cooldown = 60;
        span.innerHTML = `⏳ Aguarde (${cooldown}s)`;
        
        const timer = setInterval(() => {
            cooldown--;
            if (cooldown <= 0) {
                clearInterval(timer);
                span.innerHTML = originalText;
                waRefreshBtn.disabled = false;
            } else {
                span.innerHTML = `⏳ Aguarde (${cooldown}s)`;
            }
        }, 1000);
    });
}

// Funções do Modal "Como Localizar?"
function showHowToFindModal() {
    const modal = document.getElementById('howToFindModal');
    if (!modal) return;
    modal.style.display = 'flex';
    setTimeout(() => {
        modal.style.opacity = '1';
        const content = modal.querySelector('.modal-content');
        if (content) content.style.transform = 'scale(1)';
    }, 10);
}

function closeHowToFindModal() {
    const modal = document.getElementById('howToFindModal');
    if (!modal) return;
    modal.style.opacity = '0';
    const content = modal.querySelector('.modal-content');
    if (content) content.style.transform = 'scale(0.9)';
    setTimeout(() => {
        modal.style.display = 'none';
    }, 200);
}

// Fecha o modal ao clicar fora da área de conteúdo
document.addEventListener('DOMContentLoaded', () => {
    const howToFindModal = document.getElementById('howToFindModal');
    if (howToFindModal) {
        howToFindModal.addEventListener('click', (e) => {
            if (e.target === e.currentTarget) {
                closeHowToFindModal();
            }
        });
    }
});

// Função utilitária universal para copiar texto (funciona em HTTPS e HTTP sem SSL)
function copyTextToClipboard(textToCopy) {
    if (!textToCopy) return Promise.reject(new Error('Nenhum texto para copiar'));
    
    if (navigator.clipboard && window.isSecureContext && typeof navigator.clipboard.writeText === 'function') {
        return navigator.clipboard.writeText(textToCopy).catch(() => {
            return fallbackCopyText(textToCopy);
        });
    } else {
        return fallbackCopyText(textToCopy);
    }
}

function fallbackCopyText(textToCopy) {
    return new Promise((resolve, reject) => {
        try {
            const textArea = document.createElement('textarea');
            textArea.value = textToCopy;
            textArea.style.position = 'fixed';
            textArea.style.top = '0';
            textArea.style.left = '0';
            textArea.style.width = '2em';
            textArea.style.height = '2em';
            textArea.style.padding = '0';
            textArea.style.border = 'none';
            textArea.style.outline = 'none';
            textArea.style.boxShadow = 'none';
            textArea.style.background = 'transparent';
            textArea.style.opacity = '0';
            document.body.appendChild(textArea);
            textArea.focus();
            textArea.select();
            
            const successful = document.execCommand('copy');
            document.body.removeChild(textArea);
            
            if (successful) {
                resolve();
            } else {
                reject(new Error('execCommand copy falhou'));
            }
        } catch (err) {
            reject(err);
        }
    });
}

// Função utilitária para copiar valor do input para a área de transferência
function copyInputText(inputId, btnElement) {
    const input = document.getElementById(inputId);
    if (!input || !input.value) return;
    
    copyTextToClipboard(input.value.trim()).then(() => {
        const originalText = btnElement.innerHTML;
        btnElement.innerHTML = '✅ Copiado!';
        btnElement.style.background = '#10b981';
        btnElement.style.color = '#ffffff';
        btnElement.style.borderColor = '#10b981';
        
        setTimeout(() => {
            btnElement.innerHTML = originalText;
            btnElement.style.background = '';
            btnElement.style.color = '';
            btnElement.style.borderColor = '';
        }, 1800);
    }).catch(err => {
        console.error('Erro ao copiar link:', err);
        showAlert('error', 'Falha ao copiar o link.');
    });
}

// Inicializa na abertura da pagina
window.onload = () => {
    setupPageFlow();
};
