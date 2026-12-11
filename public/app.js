const isIframeMode = window.location.search.includes('iframe=true') || window.self !== window.top;
if (isIframeMode) {
    document.body.classList.add('iframe-mode');
}

const themes = {
    indigo: {
        bgColor: '#e8edff',
        bgOverlay: 'rgba(232, 237, 255, 0.28)',
        accentGlow1: 'rgba(79, 70, 229, 0.12)',
        accentGlow2: 'rgba(124, 58, 237, 0.10)',
        chatBgColor: '#f5f6ff',
        chatOverlay: 'rgba(245, 246, 255, 0.62)',
        primaryGradient: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)'
    },
    blue: {
        bgColor: '#e0f2fe',
        bgOverlay: 'rgba(224, 242, 254, 0.28)',
        accentGlow1: 'rgba(2, 132, 199, 0.12)',
        accentGlow2: 'rgba(56, 189, 248, 0.10)',
        chatBgColor: '#f2faff',
        chatOverlay: 'rgba(242, 250, 255, 0.62)',
        primaryGradient: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)'
    },
    green: {
        bgColor: '#dcfce7',
        bgOverlay: 'rgba(220, 252, 231, 0.28)',
        accentGlow1: 'rgba(5, 150, 105, 0.12)',
        accentGlow2: 'rgba(52, 211, 153, 0.10)',
        chatBgColor: '#f2fdf6',
        chatOverlay: 'rgba(242, 253, 246, 0.62)',
        primaryGradient: 'linear-gradient(135deg, #059669 0%, #047857 100%)'
    },
    pink: {
        bgColor: '#fce7f3',
        bgOverlay: 'rgba(252, 231, 243, 0.28)',
        accentGlow1: 'rgba(219, 39, 119, 0.12)',
        accentGlow2: 'rgba(244, 114, 182, 0.10)',
        chatBgColor: '#fef5fa',
        chatOverlay: 'rgba(254, 245, 250, 0.62)',
        primaryGradient: 'linear-gradient(135deg, #db2777 0%, #be185d 100%)'
    },
    amber: {
        bgColor: '#fef3c7',
        bgOverlay: 'rgba(254, 243, 199, 0.28)',
        accentGlow1: 'rgba(217, 119, 6, 0.12)',
        accentGlow2: 'rgba(251, 191, 36, 0.10)',
        chatBgColor: '#fffcf0',
        chatOverlay: 'rgba(255, 252, 240, 0.62)',
        primaryGradient: 'linear-gradient(135deg, #d97706 0%, #b45309 100%)'
    },
    gray: {
        bgColor: '#e5e7eb',
        bgOverlay: 'rgba(229, 231, 235, 0.28)',
        accentGlow1: 'rgba(55, 65, 81, 0.10)',
        accentGlow2: 'rgba(156, 163, 175, 0.10)',
        chatBgColor: '#f6f7f9',
        chatOverlay: 'rgba(246, 247, 249, 0.62)',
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
    rootStyle.setProperty('--chat-bg-color', theme.chatBgColor);
    rootStyle.setProperty('--chat-overlay', theme.chatOverlay);
    rootStyle.setProperty('--primary-gradient', theme.primaryGradient);
    rootStyle.setProperty('--user-bubble', theme.primaryGradient);
    document.body.style.removeProperty('background-image');
}

// Gerador simples de Session ID ou recuperador do sessionStorage
let sessionId = sessionStorage.getItem('chatbot_session_id');
if (!sessionId) {
    sessionId = 'sess_' + Math.random().toString(36).substr(2, 9);
    sessionStorage.setItem('chatbot_session_id', sessionId);
}

const urlParams = new URLSearchParams(window.location.search);
const hash = urlParams.get('i') || urlParams.get('hash') || '';

const chatLog = document.getElementById('chatLog');
const userInput = document.getElementById('userInput');
const sendBtn = document.getElementById('sendBtn');
const demoWidgetLauncher = document.getElementById('demoWidgetLauncher');
const demoWidgetBubble = document.getElementById('demoWidgetBubble');
const collapseDemoInfoBtn = document.getElementById('collapseDemoInfoBtn');
const expandDemoInfoBtn = document.getElementById('expandDemoInfoBtn');

let isDemoMode = !isIframeMode && (!hash || hash === 'demo');
let isDemoChatOpen = true;
let isDemoInfoCollapsed = false;
let currentBotEmoji = '🤖';

function syncDemoWidgetUI() {
    document.body.classList.toggle('demo-mode', isDemoMode);
    if (!isDemoMode) {
        document.body.classList.remove('demo-chat-collapsed');
        document.body.classList.remove('demo-info-collapsed');
        return;
    }
    document.body.classList.toggle('demo-chat-collapsed', !isDemoChatOpen);
    document.body.classList.toggle('demo-info-collapsed', isDemoInfoCollapsed);
    if (demoWidgetLauncher) {
        demoWidgetLauncher.textContent = isDemoChatOpen ? '✕' : currentBotEmoji;
        const label = isDemoChatOpen ? 'Recolher chat' : 'Reabrir chat';
        demoWidgetLauncher.title = label;
        demoWidgetLauncher.setAttribute('aria-label', label);
    }
}

syncDemoWidgetUI();

// Parser simples para formatar Markdown na interface do chat (negrito, links e codigo)
function parseMarkdown(text) {
    // Escapar tags HTML básicas
    let html = text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    
    // Restaura tags de imagem seguras (data url base64)
    html = html.replace(/&lt;img src="data:image\/(png|jpeg|jpg|gif);base64,([\s\S]*?)" style="([\s\S]*?)" \/&gt;/g, '<img src="data:image/$1;base64,$2" style="$3" />');

    // Negrito: **texto**
    html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    
    // Monospaçado / Código: `texto`
    html = html.replace(/`(.*?)`/g, '<code>$1</code>');
    
    // Links: [texto](url) (bloqueia esquemas inseguros como javascript:)
    html = html.replace(/\[(.*?)\]\((.*?)\)/g, (match, label, url) => {
        const cleanUrl = String(url || '').trim();
        if (!/^https?:\/\/|^\//i.test(cleanUrl)) {
            return label;
        }
        return `<a href="${cleanUrl}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });
    
    // Quebras de linha
    html = html.replace(/\n/g, '<br>');
    
    return html;
}

function isPixCopiaECola(text) {
    if (typeof text !== 'string') return false;
    const clean = text.trim();
    return /^000201/.test(clean) && /br\.gov\.bcb\.pix/i.test(clean);
}

function escapeHtmlPlain(text) {
    return String(text || '')
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

function copyPlainText(textToCopy) {
    if (navigator.clipboard && window.isSecureContext && typeof navigator.clipboard.writeText === 'function') {
        return navigator.clipboard.writeText(textToCopy);
    }
    return new Promise((resolve, reject) => {
        try {
            const ta = document.createElement('textarea');
            ta.value = textToCopy;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            const ok = document.execCommand('copy');
            document.body.removeChild(ta);
            if (ok) resolve();
            else reject(new Error('Falha ao copiar'));
        } catch (err) {
            reject(err);
        }
    });
}

function appendMessage(sender, text, options = null, isIdentified = false, extraButtons = null, { showActions = true, skipScroll = false } = {}) {
    const messageDiv = document.createElement('div');
    if (sender === 'blocked-bot') {
        messageDiv.classList.add('message', 'bot', 'blocked-bot');
    } else {
        messageDiv.classList.add('message', sender);
    }

    const rawTrimmed = typeof text === 'string' ? text.trim() : '';
    if (sender === 'bot' && isPixCopiaECola(rawTrimmed)) {
        const codeBlock = document.createElement('div');
        codeBlock.style.fontFamily = 'monospace';
        codeBlock.style.fontSize = '13px';
        codeBlock.style.wordBreak = 'break-all';
        codeBlock.style.userSelect = 'all';
        codeBlock.textContent = rawTrimmed;
        messageDiv.appendChild(codeBlock);

        const copyWrap = document.createElement('div');
        copyWrap.style.marginTop = '10px';
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'option-btn';
        copyBtn.innerHTML = '📋 Copiar código PIX';
        copyBtn.onclick = () => {
            copyPlainText(rawTrimmed).then(() => {
                copyBtn.innerHTML = '✅ Código PIX copiado!';
                setTimeout(() => {
                    copyBtn.innerHTML = '📋 Copiar código PIX';
                }, 2000);
            }).catch(() => {});
        };
        copyWrap.appendChild(copyBtn);
        messageDiv.appendChild(copyWrap);
    } else {
        messageDiv.innerHTML = parseMarkdown(text);
    }
    
    // Adiciona botões interativos se for a saudação inicial ou incluir opções (apenas no último bloco)
    if (sender === 'bot' && showActions) {
        const optionsDiv = document.createElement('div');
        optionsDiv.classList.add('options-container');
        
        if (options && Array.isArray(options) && options.length > 0) {
            options.forEach((opt, idx) => {
                const btn = document.createElement('button');
                btn.classList.add('option-btn');
                btn.innerHTML = `${idx + 1} - ${opt.label}`;
                btn.onclick = () => {
                    if (opt.url) {
                        window.open(opt.url, '_blank');
                    } else if (opt.id === 'sair') {
                        sendQuickMessage('Sair');
                    } else {
                        sendQuickMessage(String(idx + 1));
                    }
                };
                optionsDiv.appendChild(btn);
            });
        }

        // Determina se deve mostrar o botão Sair
        const hasExitOption = options && options.some(opt => opt.id === 'sair');
        const isInitialGreeting = (!isIdentified && options && options.length > 0 && chatLog.children.length <= 1);
        if (!isInitialGreeting && !hasExitOption) {
            const exitBtn = document.createElement('button');
            exitBtn.classList.add('option-btn');
            exitBtn.style.border = '1px dashed rgba(220, 38, 38, 0.3)';
            exitBtn.innerHTML = '❌ Sair';
            exitBtn.onclick = () => sendQuickMessage('Sair');
            optionsDiv.appendChild(exitBtn);
        }
        
        messageDiv.appendChild(optionsDiv);
    }
    
    chatLog.appendChild(messageDiv);
    if (!skipScroll) {
        setTimeout(() => {
            chatLog.scrollTop = messageDiv.offsetTop - chatLog.offsetTop;
        }, 50);
    }
    return messageDiv;
}

function appendBotPayload(data) {
    if (Array.isArray(data.messages) && data.messages.length > 1) {
        let firstBubble = null;
        data.messages.forEach((part, idx) => {
            const isLast = idx === data.messages.length - 1;
            const el = appendMessage(
                'bot',
                part,
                isLast ? data.options : null,
                data.isIdentified,
                isLast ? data.extraButtons : null,
                { showActions: isLast, skipScroll: true }
            );
            if (idx === 0) firstBubble = el;
        });
        if (firstBubble) {
            setTimeout(() => {
                chatLog.scrollTop = firstBubble.offsetTop - chatLog.offsetTop;
            }, 50);
        }
        return;
    }
    appendMessage('bot', data.response, data.options, data.isIdentified, data.extraButtons);
}

// Mostra o indicador de digitação do Bot
let typingIndicator = null;
function showTypingIndicator() {
    if (typingIndicator) return;
    
    typingIndicator = document.createElement('div');
    typingIndicator.classList.add('message', 'bot');
    
    const indicatorContent = document.createElement('div');
    indicatorContent.classList.add('typing-indicator');
    indicatorContent.innerHTML = `
        <div class="typing-dot"></div>
        <div class="typing-dot"></div>
        <div class="typing-dot"></div>
    `;
    
    typingIndicator.appendChild(indicatorContent);
    chatLog.appendChild(typingIndicator);
    setTimeout(() => {
        if (typingIndicator && chatLog) {
            chatLog.scrollTop = typingIndicator.offsetTop - chatLog.offsetTop;
        }
    }, 50);
}

// Remove o indicador de digitação do Bot
function removeTypingIndicator() {
    if (typingIndicator) {
        typingIndicator.remove();
        typingIndicator = null;
    }
}

// Envia uma mensagem digitada pelo usuário
async function sendMessage(textToSend = null) {
    const text = textToSend || userInput.value;
    if (!text.trim()) return;
    
    if (!textToSend) {
        userInput.value = '';
    }
    
    const cleanText = text.trim().toLowerCase();
    const isExit = (cleanText === 'sair' || cleanText === 'limpar' || cleanText === 'novo' || cleanText === 'menu');
    
    if (isExit) {
        chatLog.innerHTML = '';
    } else {
        // Exibe a mensagem do usuário no log
        appendMessage('user', text);
    }
    
    // Mostra indicador de digitação
    showTypingIndicator();
    
    try {
        const response = await fetch('/api/chat', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                sessionId: sessionId,
                message: text,
                hash: hash
            })
        });
        
        const data = await response.json();
        removeTypingIndicator();
        if (data.blocked) {
            try {
                const cacheKey = `bot_info_${hash}`;
                const prevCached = JSON.parse(localStorage.getItem(cacheKey) || '{}');
                localStorage.setItem(cacheKey, JSON.stringify({
                    ...prevCached,
                    blocked: true,
                    blockedMessage: data.response
                }));
            } catch (e) {}
            applyBlockedState({ blockedMessage: data.response });
            return;
        }
        if (data.response) {
            appendBotPayload(data);
        } else {
            appendMessage('bot', 'Desculpe, não consegui consultar a informação.');
        }

        if (data.redirectUrl) {
            window.open(data.redirectUrl, '_blank');
        }
    } catch (err) {
        removeTypingIndicator();
        console.error('Erro ao enviar mensagem:', err);
        appendMessage('bot', 'Ops, tive problemas para me conectar. 🤔 \nTente novamente mais tarde ou entre em contato direto com a escola.');
    }
}

// Envia uma mensagem rápida via clique de botão
function sendQuickMessage(text) {
    sendMessage(text);
}

// Aplica as informações dinâmicas do Bot (título, emoji, logo e tema) na interface do chat
function applyBotInfo(infoData) {
    if (!infoData) return;
    if (infoData.title) {
        const titleEl = document.querySelector('.header-title h1');
        if (titleEl) titleEl.textContent = infoData.title;
        document.title = infoData.title;
    }
    const headerLogoEl = document.querySelector('.header-logo');
    if (headerLogoEl) {
        if (infoData.logo) {
            headerLogoEl.style.display = 'none';
            let customLogo = document.querySelector('.header-custom-logo');
            if (!customLogo) {
                customLogo = document.createElement('img');
                customLogo.className = 'header-custom-logo';
                customLogo.style.height = '40px';
                customLogo.style.width = 'auto';
                customLogo.style.objectFit = 'contain';
                customLogo.style.marginRight = '12px';
                headerLogoEl.parentNode.insertBefore(customLogo, headerLogoEl.nextSibling);
            }
            customLogo.src = infoData.logo;
            customLogo.style.display = 'block';
        } else {
            headerLogoEl.style.display = 'flex';
            if (infoData.emoji) {
                headerLogoEl.textContent = infoData.emoji;
            }
            const customLogo = document.querySelector('.header-custom-logo');
            if (customLogo) {
                customLogo.style.display = 'none';
            }
        }
    }
    if (infoData.theme) {
        applyTheme(infoData.theme);
    }
    if (infoData.emoji) {
        currentBotEmoji = infoData.emoji;
    }
    if (demoWidgetBubble && infoData.widget_text) {
        demoWidgetBubble.textContent = String(infoData.widget_text).trim().substring(0, 20) || 'Posso ajudar?';
    }
    if (infoData.is_demo === false && hash) {
        isDemoMode = false;
    } else if (infoData.is_demo === true && !isIframeMode) {
        isDemoMode = true;
    }
    syncDemoWidgetUI();
}

function applyBlockedState(infoData) {
    removeTypingIndicator();
    chatLog.innerHTML = '';
    
    // Altera o status para "Offline" no header
    const statusEl = document.querySelector('.header-title p');
    if (statusEl) {
        statusEl.textContent = 'Offline';
        statusEl.style.color = '#ef4444'; // Vermelho para indicar offline
    }
    
    // Adiciona a mensagem offline do bot sem opções ou botões
    appendMessage('blocked-bot', infoData.blockedMessage || 'Desculpe, estou sem conexão. 😕 \nTente novamente mais tarde. Para casos urgentes, entre em contato direto com a escola.');
    
    // Oculta a área de input
    const inputArea = document.querySelector('.input-area');
    if (inputArea) {
        inputArea.style.display = 'none';
    }
}

// Inicializa a conversa com a saudação inicial do chatbot
async function initChat() {
    showTypingIndicator();
    
    // Tenta carregar imediatamente do cache local para evitar piscadas
    const cacheKey = `bot_info_${hash}`;
    const cachedInfo = localStorage.getItem(cacheKey);
    let wasBlockedCached = false;
    if (cachedInfo) {
        try {
            const parsed = JSON.parse(cachedInfo);
            applyBotInfo(parsed);
            if (parsed.blocked) {
                wasBlockedCached = true;
                applyBlockedState(parsed);
            }
        } catch (e) {
            console.error('Erro ao ler cache do bot info:', e);
        }
    }
    
    let infoData = null;
    try {
        const infoRes = await fetch(`/api/info?i=${hash}`);
        infoData = await infoRes.json();
        localStorage.setItem(cacheKey, JSON.stringify(infoData));
        applyBotInfo(infoData);

        if (infoData.blocked) {
            applyBlockedState(infoData);
            return;
        } else {
            // Se estava bloqueado no cache mas agora está liberado, restaura os elementos
            const inputArea = document.querySelector('.input-area');
            if (inputArea) inputArea.style.display = 'flex';
            const statusEl = document.querySelector('.header-title p');
            if (statusEl) {
                statusEl.textContent = 'Online';
                statusEl.style.color = '';
            }
        }
    } catch (err) {
        console.error('Erro ao carregar informações do bot:', err);
        if (wasBlockedCached) return;
    }

    try {
        const chatRes = await fetch('/api/chat', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                sessionId: sessionId,
                message: 'menu',
                hash: hash
            })
        });
        const data = await chatRes.json();
        removeTypingIndicator();
        if (data.blocked) {
            try {
                const cacheKey = `bot_info_${hash}`;
                const prevCached = JSON.parse(localStorage.getItem(cacheKey) || '{}');
                localStorage.setItem(cacheKey, JSON.stringify({
                    ...prevCached,
                    blocked: true,
                    blockedMessage: data.response
                }));
            } catch (e) {}
            applyBlockedState({ blockedMessage: data.response });
            return;
        }
        if (data.response) {
            appendBotPayload(data);
        }
    } catch (err) {
        removeTypingIndicator();
        console.error('Erro ao inicializar chat:', err);
        appendMessage('bot', 'Olá! Seja bem-vindo. Por favor, envie uma mensagem para começar.');
    }
}

// Event Listeners
document.querySelectorAll('.demo-copy-pill[data-copy]').forEach((pill) => {
    pill.addEventListener('click', () => {
        const val = pill.getAttribute('data-copy') || '';
        if (!val) return;
        copyPlainText(val).then(() => {
            pill.classList.add('copied');
            const hint = pill.querySelector('.demo-copy-hint');
            const prevHint = hint ? hint.textContent : '';
            if (hint) hint.textContent = '✅';
            setTimeout(() => {
                pill.classList.remove('copied');
                if (hint) hint.textContent = prevHint || '📋';
            }, 1400);
        }).catch(() => {});
    });
});

if (demoWidgetLauncher) {
    demoWidgetLauncher.addEventListener('click', () => {
        if (!isDemoMode) return;
        isDemoChatOpen = !isDemoChatOpen;
        syncDemoWidgetUI();
    });
}
if (collapseDemoInfoBtn) {
    collapseDemoInfoBtn.addEventListener('click', () => {
        if (!isDemoMode) return;
        isDemoInfoCollapsed = true;
        syncDemoWidgetUI();
    });
}
if (expandDemoInfoBtn) {
    expandDemoInfoBtn.addEventListener('click', () => {
        if (!isDemoMode) return;
        isDemoInfoCollapsed = false;
        syncDemoWidgetUI();
    });
}
sendBtn.addEventListener('click', () => sendMessage());
userInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        sendMessage();
    }
});

// Inicialização automática ao carregar a página
window.onload = initChat;
