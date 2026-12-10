/**
 * DKSOFT Chatbot - Tela pública de login administrativo
 * Copyright © 2026.
 */

const loginForm = document.getElementById('loginForm');
const loginSchoolId = document.getElementById('loginSchoolId');
const loginSchoolCnpj = document.getElementById('loginSchoolCnpj');
const loginValidateBtn = document.getElementById('loginValidateBtn');
const howToFindTrigger = document.getElementById('howToFindTrigger');
const closeHowToFindBtn = document.getElementById('closeHowToFindBtn');
const howToFindModal = document.getElementById('howToFindModal');
const sessionExpiredBanner = document.getElementById('sessionExpiredBanner');

(function checkExpiredQueryNotice() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('expired') === '1') {
        if (sessionExpiredBanner) {
            sessionExpiredBanner.style.display = 'block';
        }
        window.history.replaceState(null, '', window.location.pathname);
    }
})();

function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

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

let customModalCloseTimer = null;
function showCustomModal({ title, message, icon = '⚠️', onConfirm }) {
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
    btnCancel.style.display = 'none';
    btnConfirm.textContent = 'OK';

    modal.style.display = 'flex';
    modal.offsetHeight;
    modal.style.opacity = '1';
    modal.querySelector('.modal-content').style.transform = 'scale(1)';

    const newBtnConfirm = btnConfirm.cloneNode(true);
    btnConfirm.parentNode.replaceChild(newBtnConfirm, btnConfirm);

    newBtnConfirm.addEventListener('click', () => {
        modal.style.opacity = '0';
        modal.querySelector('.modal-content').style.transform = 'scale(0.9)';
        customModalCloseTimer = setTimeout(() => {
            modal.style.display = 'none';
            customModalCloseTimer = null;
        }, 200);
        if (onConfirm) onConfirm();
    });
}

function showAlert(type, message) {
    if (type === 'success') {
        showCustomModal({ title: 'Sucesso', message, icon: '🎉' });
    } else {
        showCustomModal({ title: 'Erro', message, icon: '❌' });
    }
}

function showHowToFindModal() {
    if (!howToFindModal) return;
    howToFindModal.style.display = 'flex';
    setTimeout(() => {
        howToFindModal.style.opacity = '1';
        const content = howToFindModal.querySelector('.modal-content');
        if (content) content.style.transform = 'scale(1)';
    }, 10);
}

function closeHowToFindModal() {
    if (!howToFindModal) return;
    howToFindModal.style.opacity = '0';
    const content = howToFindModal.querySelector('.modal-content');
    if (content) content.style.transform = 'scale(0.9)';
    setTimeout(() => {
        howToFindModal.style.display = 'none';
    }, 200);
}

async function validateSchool(e) {
    if (e) e.preventDefault();
    const idVal = loginSchoolId ? loginSchoolId.value.trim() : '';
    const cnpjVal = loginSchoolCnpj ? loginSchoolCnpj.value.trim() : '';

    if (!idVal || !cnpjVal) {
        showAlert('error', 'Preencha o ID da escola e o CNPJ para validar.');
        return;
    }

    if (loginValidateBtn) {
        loginValidateBtn.disabled = true;
        const span = loginValidateBtn.querySelector('span');
        if (span) span.textContent = 'Validando...';
    }

    try {
        const response = await fetch('/api/escola/validar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id_atendimento: idVal, cnpj: cnpjVal })
        });

        const data = await response.json();

        if (loginValidateBtn) {
            loginValidateBtn.disabled = false;
            const span = loginValidateBtn.querySelector('span');
            if (span) span.textContent = '🚪 Acessar';
        }

        if (data.success) {
            showCustomModal({
                title: 'Sucesso',
                message: `Escola Encontrada!<br>ID: ${escapeHtml(data.id_atendimento)}<br>Nome Fantasia: ${escapeHtml(data.nome_fantasia)}`,
                icon: '🎉',
                onConfirm: () => {
                    window.location.replace('/admin/painel');
                }
            });
        } else {
            showAlert('error', `Atenção: ${data.error || 'Confira as informações preenchidas e tente novamente.'}`);
        }
    } catch (err) {
        if (loginValidateBtn) {
            loginValidateBtn.disabled = false;
            const span = loginValidateBtn.querySelector('span');
            if (span) span.textContent = '🚪 Acessar';
        }
        console.error('Erro ao validar escola:', err);
        showAlert('error', 'Erro de comunicação ao validar a escola. Tente novamente.');
    }
}

attachMaskedInput(loginSchoolCnpj, formatCnpjOrCpf);
if (loginForm) loginForm.addEventListener('submit', validateSchool);
if (howToFindTrigger) howToFindTrigger.addEventListener('click', showHowToFindModal);
if (closeHowToFindBtn) closeHowToFindBtn.addEventListener('click', closeHowToFindModal);
if (howToFindModal) {
    howToFindModal.addEventListener('click', (e) => {
        if (e.target === e.currentTarget) {
            closeHowToFindModal();
        }
    });
}
