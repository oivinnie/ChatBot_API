/**
 * DKSOFT Chatbot - Painel Administrativo autenticado
 * Copyright © 2026.
 */

window.dkchatbot = function dkchatbot() {
    return 'Vinicius P Barbosa';
};

const themes = {
    indigo: {
        bgColor: '#e8edff',
        bgOverlay: 'rgba(232, 237, 255, 0.28)',
        accentGlow1: 'rgba(79, 70, 229, 0.12)',
        accentGlow2: 'rgba(124, 58, 237, 0.10)',
        primaryGradient: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)'
    },
    blue: {
        bgColor: '#e0f2fe',
        bgOverlay: 'rgba(224, 242, 254, 0.28)',
        accentGlow1: 'rgba(2, 132, 199, 0.12)',
        accentGlow2: 'rgba(56, 189, 248, 0.10)',
        primaryGradient: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)'
    },
    green: {
        bgColor: '#dcfce7',
        bgOverlay: 'rgba(220, 252, 231, 0.28)',
        accentGlow1: 'rgba(5, 150, 105, 0.12)',
        accentGlow2: 'rgba(52, 211, 153, 0.10)',
        primaryGradient: 'linear-gradient(135deg, #059669 0%, #047857 100%)'
    },
    pink: {
        bgColor: '#fce7f3',
        bgOverlay: 'rgba(252, 231, 243, 0.28)',
        accentGlow1: 'rgba(219, 39, 119, 0.12)',
        accentGlow2: 'rgba(244, 114, 182, 0.10)',
        primaryGradient: 'linear-gradient(135deg, #db2777 0%, #be185d 100%)'
    },
    amber: {
        bgColor: '#fef3c7',
        bgOverlay: 'rgba(254, 243, 199, 0.28)',
        accentGlow1: 'rgba(217, 119, 6, 0.12)',
        accentGlow2: 'rgba(251, 191, 36, 0.10)',
        primaryGradient: 'linear-gradient(135deg, #d97706 0%, #b45309 100%)'
    },
    gray: {
        bgColor: '#e5e7eb',
        bgOverlay: 'rgba(229, 231, 235, 0.28)',
        accentGlow1: 'rgba(55, 65, 81, 0.10)',
        accentGlow2: 'rgba(156, 163, 175, 0.10)',
        primaryGradient: 'linear-gradient(135deg, #374151 0%, #1f2937 100%)'
    }
};

function applyTheme(themeName) {
    const theme = themes[themeName] || themes.indigo;
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--bg-color', theme.bgColor);
    rootStyle.setProperty('--bg-overlay', theme.bgOverlay);
    rootStyle.setProperty('--accent-glow-1', theme.accentGlow1);
    rootStyle.setProperty('--accent-glow-2', theme.accentGlow2);
    rootStyle.setProperty('--primary-gradient', theme.primaryGradient);
    rootStyle.setProperty('--user-bubble', theme.primaryGradient);
    document.body.style.removeProperty('background-image');
}

// Hash público do widget (carregado em memória somente após autenticação via sessão HttpOnly)
let hash = '';

// DOM Elements - Config Section
const addSchoolBtn = document.getElementById('addSchoolBtn');
const schoolsCountBadge = document.getElementById('schoolsCountBadge');
const franchiseModeBadge = document.getElementById('franchiseModeBadge');
const collapsedSchoolIdsEl = document.getElementById('collapsedSchoolIds');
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
const sendPixCopiaCola = document.getElementById('sendPixCopiaCola');

const widgetPosition = document.getElementById('widgetPosition');
const widgetText = document.getElementById('widgetText');
const widgetTestLink = document.getElementById('widgetTestLink');
const widgetPreviewStage = document.getElementById('widgetPreviewStage');
const widgetPreviewBubble = document.getElementById('widgetPreviewBubble');
const widgetPreviewLauncher = document.getElementById('widgetPreviewLauncher');

const saveBtn = document.getElementById('saveBtn');
const logoutSchoolBtn = document.getElementById('logoutSchoolBtn');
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

// DOM Elements - Franchise Name Modal (ao adicionar 2ª escola)
const franchiseNameModal = document.getElementById('franchiseNameModal');
const franchiseNameModalDesc = document.getElementById('franchiseNameModalDesc');
const franchiseNameModalForm = document.getElementById('franchiseNameModalForm');
const modalFranchiseNameInput = document.getElementById('modalFranchiseNameInput');
const modalFranchiseCharCount = document.getElementById('modalFranchiseCharCount');
const modalFranchiseNameError = document.getElementById('modalFranchiseNameError');
const closeFranchiseNameModalX = document.getElementById('closeFranchiseNameModalX');
const franchiseModalAddMoreBtn = document.getElementById('franchiseModalAddMoreBtn');
const confirmFranchiseNameBtn = document.getElementById('confirmFranchiseNameBtn');

// Estado em memória das escolas gerenciadas
let schoolsData = [];
let primarySchoolInfo = { id_atendimento: '', nome_fantasia: '', cnpj: '' };
const expandedLinkIds = new Set();
const schoolHealthState = new Map();
let schoolFilterQuery = '';
let waPollingTimer = null;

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

function isFormDirty() {
    return Boolean(unsavedChangesBadge && unsavedChangesBadge.classList.contains('visible'));
}

function markDirty(isDirty = true) {
    const dirty = Boolean(isDirty);
    if (unsavedChangesBadge) {
        unsavedChangesBadge.classList.toggle('visible', dirty);
    }
    if (saveBtn) {
        saveBtn.classList.toggle('visible', dirty);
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

function redirectToLogin(expired = true) {
    if (waPollingTimer) {
        clearInterval(waPollingTimer);
        waPollingTimer = null;
    }
    localStorage.removeItem('school_hash');
    window.location.replace(expired ? '/admin?expired=1' : '/admin');
}

function handleAuthFailure(response) {
    if (response && response.status === 401) {
        redirectToLogin();
        return true;
    }
    return false;
}

// Desloga/Troca de escola
async function logoutSchool() {
    if (waPollingTimer) {
        clearInterval(waPollingTimer);
        waPollingTimer = null;
    }
    try {
        await fetch('/api/escola/logout', { method: 'POST' });
    } catch (err) {}
    localStorage.removeItem('school_hash');
    window.location.replace('/admin');
}
window.logoutSchool = logoutSchool;

// Habilita ou desabilita campos de configuração
function disableConfigFields(disabled) {
    const fields = [
        addSchoolBtn, franchiseNameInput, schoolSearchInput,
        themeSelect, botEmoji, showFinanceiro,
        showBoletim,
        showValidador, showPortalAluno, showInteressados, showTodasParcelas, sendPixCopiaCola,
        widgetPosition, widgetText, saveBtn,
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

// --- ACORDEÃO EXCLUSIVO (1 CARD POR VEZ), BLOQUEIO SEM ESCOLA & ASSISTENTE PASSO A PASSO ---
const configSectionEl = document.getElementById('configSection');
const cardSchools = document.getElementById('accordionCardSchools');
const cardAppearance = document.getElementById('accordionCardAppearance');
const cardWidget = document.getElementById('accordionCardWidget');
const cardWhatsApp = document.getElementById('accordionCardWhatsApp');
const orderedAccordionCards = [cardSchools, cardAppearance, cardWidget, cardWhatsApp].filter(Boolean);

const wizardCalloutBar = document.getElementById('wizardCalloutBar');
const wizardActiveBar = document.getElementById('wizardActiveBar');
const wizardStepInstruction = document.getElementById('wizardStepInstruction');
const startWizardBtn = document.getElementById('startWizardBtn');
const stopWizardBtn = document.getElementById('stopWizardBtn');
const wizardStep1FooterHint = document.getElementById('wizardStep1FooterHint');
const wizardNextStep1Btn = document.getElementById('wizardNextStep1Btn');
const wizardPrevStep2Btn = document.getElementById('wizardPrevStep2Btn');
const wizardNextStep2Btn = document.getElementById('wizardNextStep2Btn');
const wizardPrevStep3Btn = document.getElementById('wizardPrevStep3Btn');
const wizardNextStep3Btn = document.getElementById('wizardNextStep3Btn');
const wizardPrevStep4Btn = document.getElementById('wizardPrevStep4Btn');
const wizardFinishBtn = document.getElementById('wizardFinishBtn');

const WIZARD_STEP_INSTRUCTIONS = {
    1: 'Etapa 1 de 4: Adicione o DK-TOKEN da sua escola (ou unidades da franquia) para conectar ao DKSoft.',
    2: 'Etapa 2 de 4: Escolha o tema de cores, o ícone do assistente e quais serviços ficarão disponíveis no menu.',
    3: 'Etapa 3 de 4: Personalize o botão flutuante do site e copie as instruções para o desenvolvedor.',
    4: 'Etapa 4 de 4: Conecte o WhatsApp da escola para ativar o autoatendimento automático.'
};

const wizardState = {
    active: false,
    currentStep: 1,
    completedSteps: new Set(),
    initializedOnce: false
};

function setAccordionCardExpanded(cardEl, expanded, { scrollIntoView = false } = {}) {
    if (!cardEl) return;
    const isExpanded = Boolean(expanded);

    if (isExpanded && cardEl.classList.contains('is-locked')) {
        return;
    }

    if (isExpanded) {
        orderedAccordionCards.forEach((otherCard) => {
            if (otherCard && otherCard !== cardEl) {
                otherCard.classList.remove('expanded');
                const otherTrigger = otherCard.querySelector('.admin-accordion-trigger');
                if (otherTrigger) {
                    otherTrigger.setAttribute('aria-expanded', 'false');
                }
            }
        });
    }

    cardEl.classList.toggle('expanded', isExpanded);
    const trigger = cardEl.querySelector('.admin-accordion-trigger');
    if (trigger) {
        trigger.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
    }

    if (isExpanded && scrollIntoView) {
        setTimeout(() => {
            cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 80);
    }
}

function renderWizardState() {
    const hasSchools = Array.isArray(schoolsData) && schoolsData.length > 0;

    if (configSectionEl) {
        configSectionEl.classList.toggle('wizard-mode-active', wizardState.active);
    }
    if (wizardCalloutBar) {
        wizardCalloutBar.style.display = (!wizardState.active && hasSchools) ? 'flex' : 'none';
    }
    if (wizardActiveBar) {
        wizardActiveBar.style.display = wizardState.active ? 'flex' : 'none';
    }
    if (stopWizardBtn) {
        stopWizardBtn.style.display = hasSchools ? 'inline-flex' : 'none';
    }
    if (wizardStepInstruction) {
        wizardStepInstruction.textContent = WIZARD_STEP_INSTRUCTIONS[wizardState.currentStep] || WIZARD_STEP_INSTRUCTIONS[1];
    }

    document.querySelectorAll('.wizard-step-chip[data-wizard-step]').forEach((chip) => {
        const step = Number(chip.dataset.wizardStep);
        const isCurrent = wizardState.active && step === wizardState.currentStep;
        const isDone = wizardState.completedSteps.has(step) && !isCurrent;
        chip.classList.toggle('is-active', isCurrent);
        chip.classList.toggle('is-done', isDone);
        chip.disabled = !hasSchools && step > 1;
    });

    orderedAccordionCards.forEach((card, idx) => {
        if (!card) return;
        const step = idx + 1;
        const isCurrent = wizardState.active && step === wizardState.currentStep;
        const isDone = wizardState.active && wizardState.completedSteps.has(step) && !isCurrent;

        card.classList.toggle('wizard-active-card', isCurrent);
        card.classList.toggle('wizard-done-card', isDone);

        const pill = card.querySelector('.wizard-card-pill');
        if (pill) {
            if (!wizardState.active) {
                pill.style.display = 'none';
            } else if (isCurrent) {
                pill.className = 'wizard-card-pill is-active';
                pill.textContent = `✨ Etapa ${step} de 4`;
                pill.style.display = 'inline-flex';
            } else if (isDone) {
                pill.className = 'wizard-card-pill is-done';
                pill.textContent = '✅ Concluído';
                pill.style.display = 'inline-flex';
            } else {
                pill.style.display = 'none';
            }
        }
    });

    if (wizardNextStep1Btn) {
        wizardNextStep1Btn.disabled = !hasSchools;
    }
    if (wizardStep1FooterHint) {
        if (!hasSchools) {
            wizardStep1FooterHint.textContent = 'Adicione ao menos 1 escola com o DK-TOKEN para liberar a próxima etapa.';
        } else if (schoolsData.length >= 2) {
            wizardStep1FooterHint.textContent = 'Confira o Nome da Franquia e avance para configurar a aparência e o menu.';
        } else {
            wizardStep1FooterHint.textContent = 'Escola vinculada! Adicione outras unidades (caso seja franquia) ou avance.';
        }
    }
}

function goToWizardStep(stepNumber, { scroll = true } = {}) {
    const hasSchools = Array.isArray(schoolsData) && schoolsData.length > 0;
    const safeStep = (!hasSchools && stepNumber > 1) ? 1 : Math.min(4, Math.max(1, Number(stepNumber) || 1));

    wizardState.active = true;
    wizardState.currentStep = safeStep;
    const targetCard = orderedAccordionCards[safeStep - 1];
    if (targetCard) {
        setAccordionCardExpanded(targetCard, true, { scrollIntoView: scroll });
    }
    renderWizardState();
}

function startWizard(initialStep = 1) {
    wizardState.active = true;
    wizardState.completedSteps.clear();
    const hasSchools = Array.isArray(schoolsData) && schoolsData.length > 0;
    const safeStep = (!hasSchools && initialStep > 1) ? 1 : initialStep;
    for (let i = 1; i < safeStep; i++) {
        wizardState.completedSteps.add(i);
    }
    goToWizardStep(safeStep, { scroll: true });
}

function stopWizard({ collapseAll = false } = {}) {
    const hasSchools = Array.isArray(schoolsData) && schoolsData.length > 0;
    if (!hasSchools) {
        goToWizardStep(1, { scroll: false });
        return;
    }
    wizardState.active = false;
    if (collapseAll) {
        orderedAccordionCards.forEach(c => setAccordionCardExpanded(c, false));
    }
    renderWizardState();
}

function syncSchoolsLockState({ isInitialLoad = false } = {}) {
    const hasSchools = Array.isArray(schoolsData) && schoolsData.length > 0;
    const dependentCards = [cardAppearance, cardWidget, cardWhatsApp].filter(Boolean);

    dependentCards.forEach((card) => {
        card.classList.toggle('is-locked', !hasSchools);
        const trigger = card.querySelector('.admin-accordion-trigger');
        if (trigger) {
            trigger.setAttribute('aria-disabled', hasSchools ? 'false' : 'true');
        }
        const lockBadge = card.querySelector('.card-lock-badge');
        if (lockBadge) {
            lockBadge.style.display = hasSchools ? 'none' : 'inline-flex';
        }
        if (!hasSchools) {
            setAccordionCardExpanded(card, false);
        }
    });

    if (!hasSchools) {
        wizardState.active = true;
        wizardState.currentStep = 1;
        wizardState.completedSteps.clear();
        setAccordionCardExpanded(cardSchools, true);
    } else if (isInitialLoad && !wizardState.initializedOnce) {
        // Escola já configurada: inicia com cards recolhidos e barra discreta para ativar o assistente se desejar
        wizardState.active = false;
        orderedAccordionCards.forEach(c => setAccordionCardExpanded(c, false));
    }

    if (isInitialLoad) {
        wizardState.initializedOnce = true;
    }
    renderWizardState();
}

orderedAccordionCards.forEach((cardEl) => {
    const trigger = cardEl.querySelector('.admin-accordion-trigger');
    if (!trigger) return;
    trigger.addEventListener('click', () => {
        const hasSchools = Array.isArray(schoolsData) && schoolsData.length > 0;
        if (cardEl.classList.contains('is-locked')) {
            cardEl.classList.remove('card-locked-shake');
            void cardEl.offsetWidth;
            cardEl.classList.add('card-locked-shake');
            setTimeout(() => cardEl.classList.remove('card-locked-shake'), 450);
            setAccordionCardExpanded(cardSchools, true, { scrollIntoView: true });
            if (addSchoolBtn) {
                setTimeout(() => addSchoolBtn.focus(), 220);
            }
            return;
        }

        // Se ainda não há nenhuma escola cadastrada, mantém o Card 1 sempre expandido
        if (!hasSchools && cardEl === cardSchools && cardEl.classList.contains('expanded')) {
            return;
        }

        const nextState = !cardEl.classList.contains('expanded');
        setAccordionCardExpanded(cardEl, nextState);

        if (wizardState.active && nextState) {
            const clickedStep = Number(cardEl.dataset.stepIndex) || 1;
            wizardState.currentStep = clickedStep;
            renderWizardState();
        }
    });
});

if (wizardCalloutBar) {
    wizardCalloutBar.addEventListener('click', () => startWizard(1));
    wizardCalloutBar.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            startWizard(1);
        }
    });
}
if (startWizardBtn) {
    startWizardBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        startWizard(1);
    });
}
if (stopWizardBtn) {
    stopWizardBtn.addEventListener('click', () => stopWizard({ collapseAll: false }));
}
document.querySelectorAll('.wizard-step-chip[data-wizard-step]').forEach((chip) => {
    chip.addEventListener('click', () => {
        const targetStep = Number(chip.dataset.wizardStep) || 1;
        if (chip.disabled) return;
        goToWizardStep(targetStep, { scroll: true });
    });
});

function renderCollapsedSchoolIds() {
    if (!collapsedSchoolIdsEl) return;
    collapsedSchoolIdsEl.innerHTML = '';

    if (!Array.isArray(schoolsData) || schoolsData.length === 0) {
        const emptySpan = document.createElement('span');
        emptySpan.className = 'collapsed-school-id-empty';
        emptySpan.textContent = 'Nenhuma escola adicionada';
        collapsedSchoolIdsEl.appendChild(emptySpan);
        return;
    }

    schoolsData.forEach((school, idx) => {
        const rawId = String(
            school.id_atendimento_vinculado ||
            school.codigo_empresa ||
            (schoolsData.length === 1 ? primarySchoolInfo.id_atendimento : '') ||
            ''
        ).trim();
        const pill = document.createElement('span');
        pill.className = 'collapsed-school-id-pill';
        pill.textContent = rawId ? `ID ${rawId}` : `#${idx + 1}`;
        collapsedSchoolIdsEl.appendChild(pill);
    });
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

    if (franchiseNameGroup && franchiseNameInput) {
        if (schoolsData.length >= 2) {
            franchiseNameGroup.style.display = 'flex';
            const serverName = options.nome_franquia !== undefined ? options.nome_franquia : null;
            const suggested = options.suggested_nome_franquia || suggestTwoWords(schoolsData);
            if (suggested) {
                franchiseNameInput.placeholder = `Ex: ${suggested}`;
            }
            if (options.clearFranchiseNameInput) {
                franchiseNameInput.value = '';
            } else if (!franchiseNameInput.value.trim()) {
                franchiseNameInput.value = (serverName && serverName.trim()) || suggested;
            }
        } else {
            franchiseNameGroup.style.display = 'none';
            franchiseNameInput.value = '';
        }
    }

    renderCollapsedSchoolIds();
    renderSchoolsListOnly();
    updateHeaderTitle();
    syncSchoolsLockState({ isInitialLoad: Boolean(options.isInitialLoad) });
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
                Clique em <strong>+ Escola</strong> acima e cole primeiro o <strong>DK-TOKEN</strong> desta escola.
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

// Carrega as configurações atuais do servidor
async function loadConfig() {
    disableConfigFields(false);

    try {
        const response = await fetch('/api/config');
        if (handleAuthFailure(response)) return false;
        if (response.status === 404) {
            await logoutSchool();
            return false;
        }
        if (response.status === 403) {
            const errData = await response.json().catch(() => ({}));
            localStorage.removeItem('school_hash');
            if (errData.error === 'FORBIDDEN') {
                await logoutSchool();
                return false;
            }
            showCustomModal({
                title: 'Atenção',
                message: errData.message || 'Não foi possível entrar. Entre em contato com o suporte.',
                icon: '🔒',
                onConfirm: () => {
                    logoutSchool();
                }
            });
            return false;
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
            suggested_nome_franquia: config.suggested_nome_franquia,
            isInitialLoad: true
        });

        if (themeSelect) themeSelect.value = config.theme || 'indigo';
        if (botEmoji) botEmoji.value = config.emoji || '🤖';
        
        if (showFinanceiro) showFinanceiro.checked = config.show_financeiro !== false;
        if (showBoletim) showBoletim.checked = config.show_boletim !== false;
        if (showValidador) showValidador.checked = config.show_validador !== false;
        if (showPortalAluno) showPortalAluno.checked = config.show_plataforma !== false;
        if (showInteressados) showInteressados.checked = config.show_interessados !== false;
        if (showTodasParcelas) showTodasParcelas.checked = config.show_todas_parcelas !== false;
        if (sendPixCopiaCola) sendPixCopiaCola.checked = Boolean(config.enviar_pix_copia_cola);
        syncFinanceiroRulesState();

        if (widgetPosition) widgetPosition.value = config.widget_position || 'right';
        if (widgetText) widgetText.value = config.widget_text || 'Posso ajudar?';

        if (themeSelect) applyTheme(themeSelect.value);
        updateWidgetPreview();
        markDirty(false);

        if (widgetTestLink && hash) {
            widgetTestLink.href = `/?i=${encodeURIComponent(hash)}`;
        }

        checkAllSchoolsHealth();

        try {
            const infoResponse = await fetch(`/api/info?i=${hash}`);
            const infoData = await infoResponse.json();
            if (infoData.id_atendimento) primarySchoolInfo.id_atendimento = infoData.id_atendimento;
            if (infoData.nome_fantasia) primarySchoolInfo.nome_fantasia = infoData.nome_fantasia;
            renderCollapsedSchoolIds();
            updateHeaderTitle();
        } catch (infoErr) {
            console.error('Erro ao carregar detalhes da empresa no cabeçalho:', infoErr);
        }
        return true;
    } catch (err) {
        console.error('Erro ao carregar configuracoes:', err);
        showAlert('error', 'Falha ao carregar as configurações do servidor.');
        return false;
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
            addSchoolModalDescription.textContent = 'Cole o DK-TOKEN da escola. A conexão e as permissões necessárias serão validadas automaticamente ao adicionar.';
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
            addSchoolError.textContent = 'Informe o DK-TOKEN para validar e adicionar a escola.';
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

        const prevCount = schoolsData.length;
        const prevIds = new Set(schoolsData.map(s => String(s.id)));
        mergeServerSchoolsPreservingEdits(data.schools);
        schoolsData.forEach(s => {
            if (!prevIds.has(String(s.id))) {
                schoolHealthState.set(String(s.id), { status: 'valid', message: 'Conexão e token válidos.' });
            }
        });
        const becameFranchise = prevCount < 2 && schoolsData.length >= 2;
        schoolFilterQuery = '';
        if (schoolSearchInput) schoolSearchInput.value = '';
        closeAddSchoolModal();
        renderSchoolsSection({
            nome_franquia: data.nome_franquia,
            suggested_nome_franquia: data.suggested_nome_franquia,
            clearFranchiseNameInput: becameFranchise
        });

        if (becameFranchise) {
            markDirty(true);
            openFranchiseNameModal({
                addedMessage: data.message,
                suggestedName: data.suggested_nome_franquia || suggestTwoWords(schoolsData)
            });
            return;
        }

        if (wizardState.active && wizardState.currentStep === 1) {
            showCustomModal({
                title: 'Escola Adicionada!',
                message: `${data.message || 'Escola validada e adicionada com sucesso!'}<br><br>Deseja avançar agora para configurar a <strong>Aparência e Opções do Chat</strong> ou adicionar outra unidade (franquia)?`,
                icon: '🎉',
                isConfirm: true,
                confirmText: 'Avançar para Etapa 2 →',
                cancelText: '+ Adicionar outra unidade',
                confirmBg: '#4f46e5',
                confirmBorder: '#4f46e5',
                onConfirm: () => {
                    if (schoolsData.length >= 2 && franchiseNameInput && !franchiseNameInput.value.trim()) {
                        franchiseNameInput.focus();
                        return;
                    }
                    wizardState.completedSteps.add(1);
                    goToWizardStep(2, { scroll: true });
                }
            });
        } else {
            showAlert('success', data.message || 'Escola validada e adicionada com sucesso!');
        }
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
    modal.offsetHeight;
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

function showAlert(type, message) {
    if (type === 'success') {
        showCustomModal({ title: 'Sucesso', message, icon: '🎉' });
    } else {
        showCustomModal({ title: 'Erro', message, icon: '❌' });
    }
}

function setButtonsState(disabled, textSave = '💾 Salvar Configurações') {
    if (saveBtn) {
        saveBtn.disabled = disabled;
        const span = saveBtn.querySelector('span');
        if (span) span.textContent = textSave;
    }
}

// Salva as configurações no banco central
async function saveConfig({ silentSuccess = false } = {}) {
    if (!hash) return false;
    
    if (!showFinanceiro.checked && !showBoletim.checked && !showValidador.checked && !showPortalAluno.checked && !showInteressados.checked) {
        setAccordionCardExpanded(cardAppearance, true, { scrollIntoView: true });
        showAlert('error', 'Selecione pelo menos uma opção para ser exibida no chatbot.');
        return false;
    }

    if (schoolsData.length >= 2 && franchiseNameInput) {
        const trimmedName = franchiseNameInput.value.trim();
        if (!trimmedName) {
            setAccordionCardExpanded(franchiseNameInput.closest('[data-accordion-card]'), true, { scrollIntoView: true });
            showAlert('error', 'Preencha o Nome da Franquia para exibir no chatbot.');
            franchiseNameInput.focus();
            return false;
        }
        if (trimmedName.length > 20) {
            setAccordionCardExpanded(franchiseNameInput.closest('[data-accordion-card]'), true, { scrollIntoView: true });
            showAlert('error', 'O Nome da Franquia deve ter no máximo 20 caracteres.');
            franchiseNameInput.focus();
            return false;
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
        enviar_pix_copia_cola: sendPixCopiaCola ? sendPixCopiaCola.checked : false,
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
            return false;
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
            if (!silentSuccess) {
                if (wizardState.active && wizardState.currentStep < 4 && schoolsData.length > 0) {
                    const finishedStep = wizardState.currentStep;
                    const nextStep = finishedStep + 1;
                    showCustomModal({
                        title: 'Configurações Salvas',
                        message: 'Configurações salvas com sucesso!',
                        icon: '🎉',
                        confirmText: `Continuar para Etapa ${nextStep} →`,
                        onConfirm: () => {
                            wizardState.completedSteps.add(finishedStep);
                            goToWizardStep(nextStep, { scroll: true });
                        }
                    });
                } else {
                    showAlert('success', 'Configurações salvas com sucesso!');
                }
            }
            return true;
        } else {
            showAlert('error', `Falha ao salvar: ${data.error || 'Erro desconhecido.'}`);
            return false;
        }
    } catch (err) {
        setButtonsState(false, '💾 Salvar Configurações');
        console.error('Erro ao salvar configuracoes:', err);
        showAlert('error', 'Ocorreu um erro ao tentar enviar as configurações. Tente novamente.');
        return false;
    }
}

// Event Listeners - Config Section
if (saveBtn) saveBtn.addEventListener('click', () => saveConfig());

// Botões de avanço/retorno do Assistente dentro de cada Card
if (wizardNextStep1Btn) {
    wizardNextStep1Btn.addEventListener('click', async () => {
        if (!schoolsData || schoolsData.length === 0) {
            showAlert('error', 'Adicione ao menos uma escola com o DK-TOKEN antes de avançar.');
            return;
        }
        if (schoolsData.length >= 2 && franchiseNameInput && !franchiseNameInput.value.trim()) {
            showAlert('error', 'Preencha o Nome da Franquia para avançar.');
            franchiseNameInput.focus();
            return;
        }
        if (isFormDirty()) {
            const ok = await saveConfig({ silentSuccess: true });
            if (!ok) return;
        }
        wizardState.completedSteps.add(1);
        goToWizardStep(2, { scroll: true });
    });
}
if (wizardPrevStep2Btn) {
    wizardPrevStep2Btn.addEventListener('click', () => goToWizardStep(1, { scroll: true }));
}
if (wizardNextStep2Btn) {
    wizardNextStep2Btn.addEventListener('click', async () => {
        const prevLabel = wizardNextStep2Btn.textContent;
        wizardNextStep2Btn.disabled = true;
        wizardNextStep2Btn.textContent = 'Salvando...';
        const ok = await saveConfig({ silentSuccess: true });
        wizardNextStep2Btn.disabled = false;
        wizardNextStep2Btn.textContent = prevLabel;
        if (!ok) return;
        wizardState.completedSteps.add(2);
        goToWizardStep(3, { scroll: true });
    });
}
if (wizardPrevStep3Btn) {
    wizardPrevStep3Btn.addEventListener('click', () => goToWizardStep(2, { scroll: true }));
}
if (wizardNextStep3Btn) {
    wizardNextStep3Btn.addEventListener('click', async () => {
        if (isFormDirty()) {
            const prevLabel = wizardNextStep3Btn.textContent;
            wizardNextStep3Btn.disabled = true;
            wizardNextStep3Btn.textContent = 'Salvando...';
            const ok = await saveConfig({ silentSuccess: true });
            wizardNextStep3Btn.disabled = false;
            wizardNextStep3Btn.textContent = prevLabel;
            if (!ok) return;
        }
        wizardState.completedSteps.add(3);
        goToWizardStep(4, { scroll: true });
    });
}
if (wizardPrevStep4Btn) {
    wizardPrevStep4Btn.addEventListener('click', () => goToWizardStep(3, { scroll: true }));
}
if (wizardFinishBtn) {
    wizardFinishBtn.addEventListener('click', async () => {
        if (isFormDirty()) {
            const ok = await saveConfig({ silentSuccess: true });
            if (!ok) return;
        }
        wizardState.completedSteps.add(4);
        stopWizard({ collapseAll: true });
        showCustomModal({
            title: 'Configuração Concluída!',
            message: 'Tudo pronto! Seu DKChatBot está configurado. Você pode clicar em qualquer seção sempre que quiser fazer ajustes.',
            icon: '🎉',
            confirmText: 'Concluir'
        });
    });
}
if (logoutSchoolBtn) logoutSchoolBtn.addEventListener('click', logoutSchool);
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
        if (modalFranchiseNameInput && modalFranchiseNameInput.value !== franchiseNameInput.value) {
            modalFranchiseNameInput.value = franchiseNameInput.value.slice(0, 20);
            if (modalFranchiseCharCount) {
                modalFranchiseCharCount.textContent = `${modalFranchiseNameInput.value.length}/20`;
            }
        }
        updateHeaderTitle();
        markDirty(true);
    });
}

function openFranchiseNameModal({ addedMessage = '', suggestedName = '' } = {}) {
    if (!franchiseNameModal) return;

    setAccordionCardExpanded(cardSchools, true, { scrollIntoView: false });
    if (franchiseNameGroup) {
        franchiseNameGroup.classList.add('is-live-syncing');
    }

    if (franchiseNameModalDesc) {
        const prefix = addedMessage ? `${escapeHtml(addedMessage)}<br><br>` : '';
        franchiseNameModalDesc.innerHTML = `${prefix}Com 2 ou mais unidades, o <strong>Modo Franquia</strong> fica ativo. Informe abaixo o <strong>Nome da Franquia</strong> que aparecerá no título do chat e na saudação aos alunos:`;
    }

    const currentVal = (franchiseNameInput ? franchiseNameInput.value : '').trim().slice(0, 20);
    if (modalFranchiseNameInput) {
        modalFranchiseNameInput.value = currentVal;
        modalFranchiseNameInput.placeholder = suggestedName ? `Ex: ${suggestedName}` : 'Ex: Nome da Franquia';
    }
    if (modalFranchiseCharCount) {
        modalFranchiseCharCount.textContent = `${currentVal.length}/20`;
    }
    if (modalFranchiseNameError) {
        modalFranchiseNameError.style.display = 'none';
        modalFranchiseNameError.textContent = '';
    }

    const inStep1Wizard = wizardState.active && wizardState.currentStep === 1;
    if (franchiseModalAddMoreBtn) {
        franchiseModalAddMoreBtn.style.display = inStep1Wizard ? 'inline-flex' : 'none';
        franchiseModalAddMoreBtn.disabled = false;
    }
    if (confirmFranchiseNameBtn) {
        confirmFranchiseNameBtn.disabled = false;
        const span = confirmFranchiseNameBtn.querySelector('span');
        if (span) {
            span.textContent = inStep1Wizard ? 'Salvar e ir para Etapa 2 →' : 'Salvar Nome da Franquia';
        }
    }

    franchiseNameModal.style.display = 'flex';
    franchiseNameModal.offsetHeight;
    franchiseNameModal.style.opacity = '1';
    franchiseNameModal.querySelector('.modal-content').style.transform = 'scale(1)';

    if (modalFranchiseNameInput) {
        setTimeout(() => modalFranchiseNameInput.focus(), 60);
    }
}

function closeFranchiseNameModal({ focusCardInputIfEmpty = false } = {}) {
    if (!franchiseNameModal) return;
    if (franchiseNameGroup) {
        franchiseNameGroup.classList.remove('is-live-syncing');
    }
    franchiseNameModal.style.opacity = '0';
    franchiseNameModal.querySelector('.modal-content').style.transform = 'scale(0.9)';
    setTimeout(() => {
        franchiseNameModal.style.display = 'none';
        if (focusCardInputIfEmpty && franchiseNameInput && !franchiseNameInput.value.trim()) {
            franchiseNameInput.focus();
        }
    }, 200);
}

async function submitFranchiseNameFromModal({ advanceWizard = false } = {}) {
    const typed = (modalFranchiseNameInput ? modalFranchiseNameInput.value : '').trim().slice(0, 20);
    if (!typed) {
        if (modalFranchiseNameError) {
            modalFranchiseNameError.textContent = 'Preencha o Nome da Franquia para continuar.';
            modalFranchiseNameError.style.display = 'block';
        }
        if (modalFranchiseNameInput) modalFranchiseNameInput.focus();
        return;
    }

    if (franchiseNameInput) {
        franchiseNameInput.value = typed;
    }
    updateHeaderTitle();

    const btnSpan = confirmFranchiseNameBtn ? confirmFranchiseNameBtn.querySelector('span') : null;
    const prevBtnText = btnSpan ? btnSpan.textContent : 'Salvar Nome da Franquia';
    if (confirmFranchiseNameBtn) confirmFranchiseNameBtn.disabled = true;
    if (franchiseModalAddMoreBtn) franchiseModalAddMoreBtn.disabled = true;
    if (btnSpan) btnSpan.textContent = 'Salvando...';

    const saved = await saveConfig({ silentSuccess: true });

    if (confirmFranchiseNameBtn) confirmFranchiseNameBtn.disabled = false;
    if (franchiseModalAddMoreBtn) franchiseModalAddMoreBtn.disabled = false;
    if (btnSpan) btnSpan.textContent = prevBtnText;

    if (!saved) return;

    closeFranchiseNameModal({ focusCardInputIfEmpty: false });

    if (advanceWizard && wizardState.active) {
        wizardState.completedSteps.add(1);
        goToWizardStep(2, { scroll: true });
    }
}

if (modalFranchiseNameInput) {
    modalFranchiseNameInput.addEventListener('input', (e) => {
        const val = e.target.value.slice(0, 20);
        if (modalFranchiseCharCount) {
            modalFranchiseCharCount.textContent = `${val.length}/20`;
        }
        if (franchiseNameInput) {
            franchiseNameInput.value = val;
        }
        if (modalFranchiseNameError && val.trim()) {
            modalFranchiseNameError.style.display = 'none';
        }
        updateHeaderTitle();
        markDirty(true);
    });
}

if (franchiseNameModalForm) {
    franchiseNameModalForm.addEventListener('submit', () => {
        const shouldAdvance = wizardState.active && wizardState.currentStep === 1;
        submitFranchiseNameFromModal({ advanceWizard: shouldAdvance });
    });
}

if (franchiseModalAddMoreBtn) {
    franchiseModalAddMoreBtn.addEventListener('click', () => {
        submitFranchiseNameFromModal({ advanceWizard: false });
    });
}

if (closeFranchiseNameModalX) {
    closeFranchiseNameModalX.addEventListener('click', () => {
        closeFranchiseNameModal({ focusCardInputIfEmpty: true });
    });
}
function syncFinanceiroRulesState() {
    const enabled = Boolean(showFinanceiro && showFinanceiro.checked);
    [showTodasParcelas, sendPixCopiaCola].forEach((cb) => {
        if (!cb) return;
        if (!enabled) {
            cb.checked = false;
        }
        cb.disabled = !enabled;
        const labelItem = cb.closest('.option-toggle-item');
        if (labelItem) {
            labelItem.classList.toggle('is-disabled', !enabled);
        }
    });
}

if (showFinanceiro) {
    showFinanceiro.addEventListener('change', () => {
        syncFinanceiroRulesState();
        markDirty(true);
    });
}
[showBoletim, showValidador, showPortalAluno, showInteressados, showTodasParcelas, sendPixCopiaCola].forEach(cb => {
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

function getWidgetEmbedScriptTag() {
    const hostUrl = window.location.origin;
    const query = hash ? `?i=${encodeURIComponent(hash)}` : '';
    return `<script src="${hostUrl}/widget.js${query}"></script>`;
}

function getDeveloperWidgetInstructions() {
    const scriptTag = getWidgetEmbedScriptTag();
    return [
        'Olá! Precisamos adicionar o botão flutuante de atendimento (Widget do DKChatBot) no site da escola.',
        '',
        'Para instalar, basta colar o código abaixo no HTML do site, imediatamente antes do fechamento da tag </body>:',
        '',
        scriptTag,
        '',
        'Observação: caso o site utilize WordPress ou outro gerenciador, o código pode ser inserido no rodapé global (footer) do tema ou por meio de um plugin de scripts no rodapé (antes de </body>) para aparecer em todas as páginas.'
    ].join('\n');
}

const copyDevInstructionsBtn = document.getElementById('copyDevInstructionsBtn');
if (copyDevInstructionsBtn) {
    copyDevInstructionsBtn.addEventListener('click', () => {
        if (isFormDirty()) {
            saveConfig({ silentSuccess: true });
        }
        copyTextToClipboard(getDeveloperWidgetInstructions()).then(() => {
            const isStep3Wizard = wizardState.active && wizardState.currentStep === 3;
            showCustomModal({
                title: 'Instruções Copiadas',
                message: 'Instruções copiadas, cole na conversa com o desenvolvedor',
                icon: '📨',
                confirmText: isStep3Wizard ? 'Ir para Etapa 4 (WhatsApp) →' : 'OK',
                onConfirm: isStep3Wizard ? () => {
                    wizardState.completedSteps.add(3);
                    goToWizardStep(4, { scroll: true });
                } : undefined
            });
        }).catch(err => {
            console.error('Erro ao copiar instruções:', err);
            showAlert('error', 'Falha ao copiar as instruções.');
        });
    });
}

// Botão de Copiar Código do Widget
const copyWidgetCodeBtn = document.getElementById('copyWidgetCodeBtn');
if (copyWidgetCodeBtn) {
    copyWidgetCodeBtn.addEventListener('click', () => {
        if (isFormDirty()) {
            saveConfig({ silentSuccess: true });
        }
        copyTextToClipboard(getWidgetEmbedScriptTag()).then(() => {
            const isStep3Wizard = wizardState.active && wizardState.currentStep === 3;
            showCustomModal({
                title: 'Código Copiado',
                message: 'O código do widget foi copiado e está pronto para colar no código do site (antes de <code>&lt;/body&gt;</code>).',
                icon: '✅',
                confirmText: isStep3Wizard ? 'Ir para Etapa 4 (WhatsApp) →' : 'OK',
                onConfirm: isStep3Wizard ? () => {
                    wizardState.completedSteps.add(3);
                    goToWizardStep(4, { scroll: true });
                } : undefined
            });
        }).catch(err => {
            console.error('Erro ao copiar código:', err);
            showAlert('error', 'Falha ao copiar o código.');
        });
    });
}

// Lógica de abertura/fechamento do seletor de Emojis
const emojiPicker = document.getElementById('emojiPicker');

if (botEmoji) {
    botEmoji.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!hash) return;
        emojiPicker.style.display = emojiPicker.style.display === 'none' ? 'grid' : 'none';
    });
}

document.querySelectorAll('.emoji-option').forEach(option => {
    option.addEventListener('click', () => {
        botEmoji.value = option.textContent;
        emojiPicker.style.display = 'none';
        updateWidgetPreview();
        markDirty(true);
    });
});

document.addEventListener('click', (e) => {
    if (emojiPicker && botEmoji && !botEmoji.contains(e.target) && !emojiPicker.contains(e.target)) {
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
const waCancelConnectBtn = document.getElementById('waCancelConnectBtn');
const waIconContainer = document.getElementById('waIconContainer');
const waDisconnectBtn = document.getElementById('waDisconnectBtn');
const waRefreshBtn = document.getElementById('waRefreshBtn');
const waActivateBtn = document.getElementById('waActivateBtn');
const waCollapsedStatusBadge = document.getElementById('waCollapsedStatusBadge');
const waPhonePairWrap = document.getElementById('waPhonePairWrap');
const waTogglePhonePairBtn = document.getElementById('waTogglePhonePairBtn');
const waPhonePairForm = document.getElementById('waPhonePairForm');
const waClosePhonePairBtn = document.getElementById('waClosePhonePairBtn');
const waPairPhoneInput = document.getElementById('waPairPhoneInput');
const waPairBtn = document.getElementById('waPairBtn');

let waPhonePairExpanded = false;
let waTermsAccepted = false;
let isRequestingPairing = false;
let isCancellingWaConnection = false;
let lastWaStatus = null;

attachMaskedInput(waPairPhoneInput, formatPhone);

function setCancelConnectBtnVisible(visible) {
    if (!waCancelConnectBtn) return;
    waCancelConnectBtn.style.display = visible ? 'inline-flex' : 'none';
}

function setPhonePairWrapVisible(visible, { resetExpanded = false } = {}) {
    if (!waPhonePairWrap) return;
    if (!visible && resetExpanded) {
        waPhonePairExpanded = false;
    }
    waPhonePairWrap.style.display = visible ? 'flex' : 'none';
    if (waTogglePhonePairBtn) {
        waTogglePhonePairBtn.style.display = waPhonePairExpanded ? 'none' : 'inline-block';
    }
    if (waPhonePairForm) {
        waPhonePairForm.style.display = waPhonePairExpanded ? 'flex' : 'none';
    }
}

if (waTogglePhonePairBtn) {
    waTogglePhonePairBtn.addEventListener('click', () => {
        waPhonePairExpanded = true;
        setPhonePairWrapVisible(true);
        if (waPairPhoneInput) {
            setTimeout(() => waPairPhoneInput.focus(), 20);
        }
    });
}

if (waClosePhonePairBtn) {
    waClosePhonePairBtn.addEventListener('click', () => {
        waPhonePairExpanded = false;
        setPhonePairWrapVisible(true);
    });
}

function setWaCollapsedStatus(state, label) {
    if (!waCollapsedStatusBadge) return;
    waCollapsedStatusBadge.className = 'wa-collapsed-status-badge';
    if (state) {
        waCollapsedStatusBadge.classList.add(`wa-state-${state}`);
    }
    waCollapsedStatusBadge.textContent = label;
}

async function checkWhatsAppStatus() {
    if (!hash || isRequestingPairing || isCancellingWaConnection) return;
    try {
        const response = await fetch(`/api/whatsapp/status?i=${encodeURIComponent(hash)}`);
        if (handleAuthFailure(response)) return;
        const data = await response.json();
        
        if (data.status === 'INITIALIZING') {
            setWaCollapsedStatus('pending', '⏳ Inicializando');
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
            setCancelConnectBtnVisible(true);
            setPhonePairWrapVisible(false);
        } else if (data.status === 'PAIRING_READY') {
            setWaCollapsedStatus('pending', '🟡 Digite o código');
            if (waStatusText) {
                waStatusText.textContent = 'Digite o código abaixo no WhatsApp do seu celular';
                waStatusText.style.color = '#d97706';
            }
            if (waQrContainer) waQrContainer.style.display = 'none';
            if (data.pairingCode) {
                if (waPairingCodeText) waPairingCodeText.textContent = data.pairingCode;
                if (waPairingCodeContainer) waPairingCodeContainer.style.display = 'flex';
                if (waIconContainer) waIconContainer.style.display = 'none';
                setCancelConnectBtnVisible(false);
            } else {
                if (waPairingCodeContainer) waPairingCodeContainer.style.display = 'none';
                if (waIconContainer) {
                    waIconContainer.style.display = 'block';
                    waIconContainer.textContent = '⏳';
                }
                setCancelConnectBtnVisible(true);
            }
            if (waDisconnectBtn) waDisconnectBtn.style.display = 'none';
            if (waActivateBtn) waActivateBtn.style.display = 'none';
            setPhonePairWrapVisible(false, { resetExpanded: true });
        } else if (data.status === 'QR_READY') {
            setWaCollapsedStatus('pending', '🟡 Aguardando leitura');
            if (waStatusText) {
                waStatusText.textContent = 'Aguardando leitura do QR Code... Se já conectou no celular, aguarde.';
                waStatusText.style.color = '#d97706';
            }
            if (waPairingCodeContainer) waPairingCodeContainer.style.display = 'none';
            
            if (data.qr) {
                if (waQrImage) waQrImage.src = data.qr;
                if (waQrContainer) waQrContainer.style.display = 'block';
                if (waIconContainer) waIconContainer.style.display = 'none';
                setPhonePairWrapVisible(true);
            } else {
                if (waQrContainer) waQrContainer.style.display = 'none';
                if (waIconContainer) {
                    waIconContainer.style.display = 'block';
                    waIconContainer.textContent = '⏳';
                }
                setPhonePairWrapVisible(false);
            }
            if (waDisconnectBtn) waDisconnectBtn.style.display = 'none';
            if (waActivateBtn) waActivateBtn.style.display = 'none';
            setCancelConnectBtnVisible(true);
        } else if (data.status === 'CONNECTED') {
            setWaCollapsedStatus('connected', '🟢 Conectado');
            let headlineHtml = '<strong>WhatsApp Conectado!</strong>';
            if (data.info && (data.info.pushname || data.info.wid)) {
                const namePart = escapeHtml(data.info.pushname || 'WhatsApp');
                const numPart = data.info.wid ? ` (${escapeHtml(data.info.wid)})` : '';
                headlineHtml = `Conectado como: <strong>${namePart}</strong>${numPart}`;
            }
            if (waStatusText) {
                waStatusText.innerHTML = `
                    <div>${headlineHtml}</div>
                    <div class="wa-connected-auto-note">O chatbot irá responder automaticamente no WhatsApp quando alguém enviar mensagem.</div>
                `;
                waStatusText.style.color = '#059669';
            }
            if (waQrContainer) waQrContainer.style.display = 'none';
            if (waPairingCodeContainer) waPairingCodeContainer.style.display = 'none';
            if (waIconContainer) {
                waIconContainer.style.display = 'block';
                waIconContainer.textContent = '✅';
            }
            if (waDisconnectBtn) waDisconnectBtn.style.display = 'inline-block';
            if (waActivateBtn) waActivateBtn.style.display = 'none';
            setCancelConnectBtnVisible(false);
            setPhonePairWrapVisible(false, { resetExpanded: true });

            if (wizardState.active && lastWaStatus && lastWaStatus !== 'CONNECTED') {
                wizardState.completedSteps.add(4);
                renderWizardState();
            }
        } else {
            setWaCollapsedStatus('disconnected', '🔴 Desconectado');
            if (waStatusText) {
                waStatusText.textContent = 'Desconectado';
                waStatusText.style.color = '#ef4444';
            }
            if (waQrContainer) waQrContainer.style.display = 'none';
            if (waPairingCodeContainer) waPairingCodeContainer.style.display = 'none';
            if (waIconContainer) {
                waIconContainer.style.display = 'block';
                waIconContainer.textContent = '❌';
            }
            if (waDisconnectBtn) waDisconnectBtn.style.display = 'none';
            if (waActivateBtn) waActivateBtn.style.display = 'inline-block';
            setCancelConnectBtnVisible(false);
            setPhonePairWrapVisible(false, { resetExpanded: true });
        }
        lastWaStatus = data.status;
    } catch (err) {
        console.error('Erro ao verificar status do WhatsApp:', err);
    }
}

function confirmWhatsAppTerms(onAccepted) {
    if (waTermsAccepted) {
        onAccepted();
        return;
    }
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
        onConfirm: () => {
            waTermsAccepted = true;
            onAccepted();
        }
    });
}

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
            setCancelConnectBtnVisible(true);
            setPhonePairWrapVisible(false, { resetExpanded: true });

            try {
                const response = await fetch(`/api/whatsapp/status?i=${encodeURIComponent(hash)}&init=true`);
                if (handleAuthFailure(response)) return;
                await response.json();
                checkWhatsAppStatus();
            } catch (err) {
                console.error('Erro ao iniciar o WhatsApp:', err);
                showCustomModal({ title: 'Erro', message: 'Falha ao iniciar o WhatsApp. Tente novamente.', icon: '❌' });
                checkWhatsAppStatus();
            }
        });
    });
}

function submitWhatsAppPhonePairing() {
    if (!hash || isRequestingPairing) return;
    const phoneDigits = waPairPhoneInput ? waPairPhoneInput.value.replace(/\D/g, '') : '';
    if (phoneDigits.length < 10 || phoneDigits.length > 15) {
        showAlert('error', 'Informe um número de WhatsApp válido com DDD (ex: (11) 99999-9999).');
        if (waPairPhoneInput) waPairPhoneInput.focus();
        return;
    }

    confirmWhatsAppTerms(async () => {
        isRequestingPairing = true;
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
        setCancelConnectBtnVisible(true);
        setPhonePairWrapVisible(false, { resetExpanded: true });

        try {
            const response = await fetch('/api/whatsapp/pair', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ hash, phone: phoneDigits })
            });
            isRequestingPairing = false;
            if (handleAuthFailure(response)) return;
            const data = await response.json();
            if ((!response.ok || !data.success) && !isCancellingWaConnection) {
                showAlert('error', data.error || 'Não foi possível gerar o código de pareamento.');
            }
            checkWhatsAppStatus();
        } catch (err) {
            isRequestingPairing = false;
            if (!isCancellingWaConnection) {
                console.error('Erro ao parear WhatsApp por código:', err);
                showAlert('error', 'Falha ao gerar o código de pareamento. Tente novamente.');
            }
            checkWhatsAppStatus();
        }
    });
}

if (waPairBtn) {
    waPairBtn.addEventListener('click', submitWhatsAppPhonePairing);
}

if (waPairPhoneInput) {
    waPairPhoneInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            submitWhatsAppPhonePairing();
        }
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

async function cancelWhatsAppConnection() {
    if (!hash || isCancellingWaConnection) return;
    isCancellingWaConnection = true;
    isRequestingPairing = false;

    if (waCancelConnectBtn) waCancelConnectBtn.disabled = true;
    if (waCancelPairingBtn) waCancelPairingBtn.disabled = true;
    if (waStatusText) {
        waStatusText.textContent = 'Cancelando conexão...';
        waStatusText.style.color = 'var(--text-secondary)';
    }
    if (waQrContainer) waQrContainer.style.display = 'none';
    if (waPairingCodeContainer) waPairingCodeContainer.style.display = 'none';
    setPhonePairWrapVisible(false, { resetExpanded: true });

    try {
        const response = await fetch('/api/whatsapp/disconnect', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ hash })
        });
        if (handleAuthFailure(response)) {
            isCancellingWaConnection = false;
            if (waCancelConnectBtn) waCancelConnectBtn.disabled = false;
            if (waCancelPairingBtn) waCancelPairingBtn.disabled = false;
            return;
        }
        await response.json().catch(() => ({}));
    } catch (err) {
        console.error('Erro ao cancelar conexão do WhatsApp:', err);
    } finally {
        isCancellingWaConnection = false;
        if (waCancelConnectBtn) waCancelConnectBtn.disabled = false;
        if (waCancelPairingBtn) waCancelPairingBtn.disabled = false;
        await checkWhatsAppStatus();
    }
}

if (waCancelConnectBtn) {
    waCancelConnectBtn.addEventListener('click', cancelWhatsAppConnection);
}

if (waCancelPairingBtn) {
    waCancelPairingBtn.addEventListener('click', cancelWhatsAppConnection);
}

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
window.copyInputText = copyInputText;

// Garante revalidação ao voltar pelo histórico (bfcache) ou ao retomar foco na aba após inatividade/revogação
window.addEventListener('pageshow', (e) => {
    if (e.persisted) {
        window.location.reload();
    }
});

async function revalidateActiveSessionOnFocus() {
    if (!hash) return;
    try {
        const res = await fetch('/api/escola/session');
        if (res.status === 401) {
            redirectToLogin(true);
            return;
        }
        const data = await res.json().catch(() => ({}));
        if (!data || data.authenticated !== true) {
            redirectToLogin(true);
        }
    } catch (err) {
        // Ignora oscilação momentânea de rede
    }
}

window.addEventListener('focus', revalidateActiveSessionOnFocus);
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
        revalidateActiveSessionOnFocus();
    }
});

async function initAdminPanel() {
    if (window.location.search) {
        window.history.replaceState(null, '', window.location.pathname);
    }
    const ok = await loadConfig();
    if (!ok) return;
    checkWhatsAppStatus();
    waPollingTimer = setInterval(checkWhatsAppStatus, 3000);
}

window.onload = initAdminPanel;
