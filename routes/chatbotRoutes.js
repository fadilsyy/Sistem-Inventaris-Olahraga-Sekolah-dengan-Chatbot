const express = require('express');
const chatbotController = require('../controllers/chatbotController');
const { protectApi } = require('../middlewares/authMiddleware');

const router = express.Router();

router.use(protectApi);
router.get('/options', chatbotController.getAssistantOptions);
router.post('/message', chatbotController.askAssistant);
router.get('/custom-key', chatbotController.getCustomKey);
router.put('/custom-key', chatbotController.upsertCustomKey);
router.delete('/custom-key', chatbotController.deleteCustomKey);

module.exports = router;