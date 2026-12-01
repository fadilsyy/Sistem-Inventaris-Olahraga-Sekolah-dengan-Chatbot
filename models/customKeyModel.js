const { getDbClient } = require('../config/db');

const TABLE_NAME = 'chatbot_custom_key';
const SINGLETON_ID = 1;
const SELECT_COLUMNS = 'id, provider, key_encrypted, key_last4, created_at, updated_at';

async function findCustomKey() {
  const supabase = getDbClient();
  const { data, error } = await supabase
    .from(TABLE_NAME)
    .select(SELECT_COLUMNS)
    .eq('id', SINGLETON_ID)
    .maybeSingle();

  if (error) throw error;
  return data;
}

async function upsertCustomKey({ provider, key_encrypted, key_last4 }) {
  const supabase = getDbClient();
  const existing = await findCustomKey();
  const nowIso = new Date().toISOString();

  if (existing && existing.provider === provider) {
    const { data, error } = await supabase
      .from(TABLE_NAME)
      .update({
        key_encrypted,
        key_last4,
        updated_at: nowIso
      })
      .eq('id', SINGLETON_ID)
      .select(SELECT_COLUMNS)
      .single();

    if (error) throw error;
    return data;
  }

  const { data, error } = await supabase
    .from(TABLE_NAME)
    .insert([
      {
        id: SINGLETON_ID,
        provider,
        key_encrypted,
        key_last4,
        created_at: nowIso,
        updated_at: nowIso
      }
    ])
    .select(SELECT_COLUMNS)
    .single();

  if (error) throw error;
  return data;
}

async function deleteCustomKey() {
  const supabase = getDbClient();
  const { error } = await supabase
    .from(TABLE_NAME)
    .delete()
    .eq('id', SINGLETON_ID);

  if (error) throw error;
  return true;
}

module.exports = {
  findCustomKey,
  upsertCustomKey,
  deleteCustomKey
};