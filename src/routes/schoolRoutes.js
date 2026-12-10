const express = require('express');
const schoolAuthController = require('../controllers/schoolAuthController');
const adminAuthService = require('../services/adminAuthService');

const router = express.Router();

router.get('/api/escola/session', schoolAuthController.getSessionStatus);
router.post('/api/escola/validar', adminAuthService.loginRateLimiter, schoolAuthController.validateSchool);
router.post('/api/escola/logout', schoolAuthController.logoutSchool);
router.post('/api/escola/sessoes/revogar', adminAuthService.requireLoginApiKey, schoolAuthController.revokeSchoolSessions);

module.exports = router;
