const express = require('express');
const viewController = require('../controllers/viewController');

const router = express.Router();

router.get('/admin', viewController.renderAdmin);

module.exports = router;
