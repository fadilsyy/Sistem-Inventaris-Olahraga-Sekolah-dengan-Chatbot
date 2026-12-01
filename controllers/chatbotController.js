const chatbotService = require('../services/chatbotService');
const customKeyService = require('../services/customKeyService');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/responseHelper');

const getAssistantOptions = asyncHandler(async (req, res) => {
  const options = await chatbotService.getPublicChatOptions();

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Daftar opsi asisten inventaris berhasil dimuat.',
    data: options
  });
});

const askAssistant = asyncHandler(async (req, res) => {
  const { message, model, reasoning } = req.body;
  const reply = await chatbotService.generateAssistantReply(message, {
    model,
    reasoning,
    clientIp: req.ip
  });
  const result = { reply };

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Respons asisten inventaris berhasil dibuat.',
    data: result
  });
});

const getCustomKey = asyncHandler(async (req, res) => {
  const status = await customKeyService.getCustomKeyStatus();

  return sendSuccess(res, {
    statusCode: 200,
    message: 'Status API key custom berhasil dimuat.',
    data: status
  });
});

const upsertCustomKey = asyncHandler(async (req, res) => {
  const { provider, apiKey, password } = req.body || {};
  const status = await customKeyService.saveCustomKey({
    provider,
    apiKey,
    password,
    userId: req.user.id,
    userEmail: req.user.email
  });

  return sendSuccess(res, {
    statusCode: 200,
    message: 'API key custom berhasil disimpan.',
    data: status
  });
});

const deleteCustomKey = asyncHandler(async (req, res) => {
  const { password } = req.body || {};
  const status = await customKeyService.removeCustomKey({
    password,
    userId: req.user.id,
    userEmail: req.user.email
  });

  return sendSuccess(res, {
    statusCode: 200,
    message: 'API key custom berhasil dihapus.',
    data: status
  });
});

module.exports = {
  getAssistantOptions,
  askAssistant,
  getCustomKey,
  upsertCustomKey,
  deleteCustomKey
};