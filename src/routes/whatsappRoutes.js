const express = require('express');
const whatsappController = require('../controllers/whatsappController');
const adminAuthService = require('../services/adminAuthService');

const router = express.Router();
const auth = adminAuthService.requireAdminSession;

router.get('/api/whatsapp/status', auth, whatsappController.getStatus);
router.post('/api/whatsapp/pair', auth, whatsappController.pairByPhone);
router.post('/api/whatsapp/disconnect', auth, whatsappController.disconnect);

module.exports = router;
