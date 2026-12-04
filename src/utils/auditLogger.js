import { supabase } from '../config/supabase';

export async function logSystemAudit({
  userId = null,
  userEmail = 'sistema',
  role = 'USUARIO',
  module = 'GENERAL',
  action = 'ACCION',
  summary = '',
  recordId = null,
  oldData = null,
  metadata = {}
}) {
  const newDataPayload = {
    user_email: userEmail || 'sistema',
    role: role || 'USUARIO',
    summary: summary || '',
    ...metadata
  };

  try {
    const { error: rpcError } = await supabase.rpc('record_system_audit', {
      p_action: action || 'ACCION',
      p_table_name: module || 'GENERAL',
      p_record_id: recordId || null,
      p_old_data: oldData || null,
      p_new_data: newDataPayload
    });

    if (!rpcError) return true;

    let resolvedUserId = userId;
    if (!resolvedUserId) {
      const { data: authData } = await supabase.auth.getUser();
      resolvedUserId = authData?.user?.id || null;
    }

    const { error: insError } = await supabase.from('audit_logs').insert([
      {
        user_id: resolvedUserId,
        action: action || 'ACCION',
        table_name: module || 'GENERAL',
        record_id: recordId || null,
        old_data: oldData || null,
        new_data: newDataPayload
      }
    ]);

    if (insError) {
      console.error('Error insertando en audit_logs:', insError.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error('Excepción en logSystemAudit:', err?.message || err);
    return false;
  }
}