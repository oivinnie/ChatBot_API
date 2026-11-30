/**
 * DKSOFT Chatbot - Configuração da aplicação Express
 */

const express = require('express');
const path = require('path');
const env = require('./config/env');
const routes = require('./routes');
const viewController = require('./controllers/viewController');

const app = express();

app.set('trust proxy', 1);
app.use(express.json());

// Middleware para habilitar CORS apenas em rotas públicas (widget/chat), mantendo rotas admin same-origin
app.use((req, res, next) => {
    const reqPath = req.path || '';
    const isAdminOrAuthRoute = reqPath.startsWith('/api/config') || reqPath.startsWith('/api/escola') || reqPath.startsWith('/api/whatsapp');
    if (!isAdminOrAuthRoute) {
        res.header('Access-Control-Allow-Origin', '*');
        res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
        res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        if (req.method === 'OPTIONS') {
            return res.sendStatus(200);
        }
    }
    next();
});

// Serve arquivos estáticos (Views) da pasta public
app.use(express.static(path.join(env.ROOT_DIR, 'public')));

// Rotas da aplicação (Views e API)
app.use(routes);

// Middleware para tratar erros 404 (página ou rota não encontrada)
app.use(viewController.handleNotFound);

module.exports = app;
