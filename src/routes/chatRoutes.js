const express = require('express');
const chatController = require('../controllers/chatController');

const router = express.Router();

router.post('/api/chat', chatController.handleChat);
router.get('/api/info', chatController.getInfo);

module.exports = router;
