const express = require('express');
const whatsappController = require('../controllers/whatsappController');

const router = express.Router();

router.get('/api/whatsapp/status', whatsappController.getStatus);
router.post('/api/whatsapp/disconnect', whatsappController.disconnect);

module.exports = router;
