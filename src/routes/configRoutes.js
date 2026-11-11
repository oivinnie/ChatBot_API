const express = require('express');
const configController = require('../controllers/configController');

const router = express.Router();

router.get('/api/config', configController.getConfig);
router.post('/api/config', configController.saveConfig);
router.post('/api/config/escolas', configController.addSchool);
router.get('/api/config/escolas/health', configController.checkSchoolsHealth);
router.post('/api/config/escolas/:schoolId/test', configController.testSchoolToken);
router.delete('/api/config/escolas/:schoolId', configController.removeSchool);

module.exports = router;
