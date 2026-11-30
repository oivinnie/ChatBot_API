const express = require('express');
const configController = require('../controllers/configController');
const adminAuthService = require('../services/adminAuthService');

const router = express.Router();
const auth = adminAuthService.requireAdminSession;

router.get('/api/config', auth, configController.getConfig);
router.post('/api/config', auth, configController.saveConfig);
router.post('/api/config/escolas', auth, configController.addSchool);
router.get('/api/config/escolas/health', auth, configController.checkSchoolsHealth);
router.post('/api/config/escolas/:schoolId/test', auth, configController.testSchoolToken);
router.delete('/api/config/escolas/:schoolId', auth, configController.removeSchool);

module.exports = router;
