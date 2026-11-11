const express = require('express');
const schoolAuthController = require('../controllers/schoolAuthController');

const router = express.Router();

router.post('/api/escola/validar', schoolAuthController.validateSchool);

module.exports = router;
