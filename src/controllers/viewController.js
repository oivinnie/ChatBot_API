/**
 * DKSOFT Chatbot - ViewController
 * Entrega das páginas HTML estáticas (Views) e fallback 404
 */

const path = require('path');
const env = require('../config/env');

function renderAdmin(req, res) {
    res.sendFile(path.join(env.ROOT_DIR, 'public', 'admin.html'));
}

function handleNotFound(req, res) {
    if (req.method === 'GET' && !req.path.startsWith('/api/')) {
        res.status(404).sendFile(path.join(env.ROOT_DIR, 'public', '404.html'));
    } else {
        res.status(404).json({ error: 'Not found' });
    }
}

module.exports = {
    renderAdmin,
    handleNotFound
};
