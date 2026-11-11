/**
 * DKSOFT Chatbot - Configuração da aplicação Express
 */

const express = require('express');
const path = require('path');
const env = require('./config/env');
const routes = require('./routes');
const viewController = require('./controllers/viewController');

const app = express();

app.use(express.json());

// Middleware para habilitar CORS (Cross-Origin Resource Sharing)
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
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
