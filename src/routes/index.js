const express = require('express');
const viewRoutes = require('./viewRoutes');
const chatRoutes = require('./chatRoutes');
const configRoutes = require('./configRoutes');
const schoolRoutes = require('./schoolRoutes');
const whatsappRoutes = require('./whatsappRoutes');

const router = express.Router();

router.use(viewRoutes);
router.use(chatRoutes);
router.use(configRoutes);
router.use(schoolRoutes);
router.use(whatsappRoutes);

module.exports = router;
