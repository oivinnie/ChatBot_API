const express = require('express');
const viewController = require('../controllers/viewController');

const router = express.Router();

router.get('/admin', viewController.renderAdminLogin);
router.get('/admin.html', (req, res) => res.redirect('/admin'));
router.get('/admin/login.js', viewController.renderAdminLoginJs);
router.get('/admin/painel', viewController.renderAdminPanel);
router.get('/admin/painel.js', viewController.renderAdminPanelJs);

module.exports = router;
