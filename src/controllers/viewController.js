/**
 * DKSOFT Chatbot - ViewController
 * Entrega das páginas HTML/JS (Views) com proteção de sessão no painel admin e fallback 404
 */

const path = require('path');
const env = require('../config/env');
const adminAuthService = require('../services/adminAuthService');

function setNoStoreHeaders(res) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
}

async function renderAdminLogin(req, res) {
    setNoStoreHeaders(res);
    const check = await adminAuthService.verifyActiveSession(req);
    if (check.valid) {
        return res.redirect('/admin/painel');
    }
    if (check.hadCookie) {
        adminAuthService.clearAdminSessionCookie(res, req);
    }
    return res.sendFile(path.join(env.ROOT_DIR, 'src', 'views', 'admin-login.html'));
}

function renderAdminLoginJs(req, res) {
    setNoStoreHeaders(res);
    res.type('application/javascript');
    return res.sendFile(path.join(env.ROOT_DIR, 'src', 'views', 'admin-login.js'));
}

async function renderAdminPanel(req, res) {
    setNoStoreHeaders(res);
    const check = await adminAuthService.verifyActiveSession(req);
    if (!check.valid) {
        if (check.hadCookie) {
            adminAuthService.clearAdminSessionCookie(res, req);
            return res.redirect('/admin?expired=1');
        }
        return res.redirect('/admin');
    }
    return res.sendFile(path.join(env.ROOT_DIR, 'src', 'views', 'admin-panel.html'));
}

async function renderAdminPanelJs(req, res) {
    setNoStoreHeaders(res);
    const check = await adminAuthService.verifyActiveSession(req);
    if (!check.valid) {
        if (check.hadCookie) {
            adminAuthService.clearAdminSessionCookie(res, req);
        }
        return res.status(401).type('application/javascript').send('window.location.replace("/admin?expired=1");');
    }
    res.type('application/javascript');
    return res.sendFile(path.join(env.ROOT_DIR, 'src', 'views', 'admin-panel.js'));
}

function handleNotFound(req, res) {
    if (req.method === 'GET' && !req.path.startsWith('/api/')) {
        res.status(404).sendFile(path.join(env.ROOT_DIR, 'public', '404.html'));
    } else {
        res.status(404).json({ error: 'Not found' });
    }
}

module.exports = {
    renderAdminLogin,
    renderAdminLoginJs,
    renderAdminPanel,
    renderAdminPanelJs,
    handleNotFound
};
