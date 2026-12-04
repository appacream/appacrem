import React, { useState } from 'react';
import { supabase } from '../../config/supabase';
import { logSystemAudit } from '../../utils/auditLogger';
import { KeyRound, UserCheck, CheckCircle, AlertCircle, ShieldAlert } from 'lucide-react';

export default function AccountSettingsModule({ userId = null, profile = null, userEmail = '' }) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (newPassword.length < 6) {
      setErrorMsg('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMsg('Las contraseñas no coinciden.');
      return;
    }

    try {
      setSaving(true);
      const { error } = await supabase.auth.updateUser({
        password: newPassword
      });

      if (error) throw error;

      await logSystemAudit({
        userId,
        userEmail: userEmail || profile?.email || 'sistema',
        role: profile?.roles?.name || 'USUARIO',
        module: 'CUENTA_SEGURIDAD',
        action: 'CAMBIO_CONTRASENA',
        summary: `Actualizó su contraseña desde Configuración de Cuenta`
      });

      setNewPassword('');
      setConfirmPassword('');
      setSuccessMsg('Contraseña actualizada correctamente. Úsala en tu próximo inicio de sesión.');
    } catch (err) {
      console.error('Error actualizando contraseña:', err?.message || err);
      setErrorMsg(err?.message || 'No se pudo actualizar la contraseña.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Datos de perfil */}
      <div className="bg-white rounded-lg shadow border border-gray-200 p-6">
        <div className="flex items-center space-x-2 border-b border-gray-200 pb-3 mb-4">
          <UserCheck className="w-5 h-5 text-blue-600" />
          <h2 className="text-lg font-bold text-gray-800">Datos del Usuario y Perfil</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="p-3 bg-slate-50 rounded border border-slate-200">
            <span className="text-xs text-gray-500 block">Nombre Completo</span>
            <span className="font-bold text-gray-800">
              {profile?.first_name || ''} {profile?.last_name || ''}
            </span>
          </div>

          <div className="p-3 bg-slate-50 rounded border border-slate-200">
            <span className="text-xs text-gray-500 block">Correo Electrónico</span>
            <span className="font-bold text-gray-800">{userEmail || profile?.email || '-'}</span>
          </div>

          <div className="p-3 bg-slate-50 rounded border border-slate-200">
            <span className="text-xs text-gray-500 block">Rol Asignado</span>
            <span className="inline-block mt-0.5 text-xs font-bold uppercase bg-blue-100 text-blue-700 px-2 py-0.5 rounded">
              {profile?.roles?.name || 'Sin rol'}
            </span>
          </div>

          <div className="p-3 bg-slate-50 rounded border border-slate-200">
            <span className="text-xs text-gray-500 block">Estado de Cuenta</span>
            <span className="font-bold text-emerald-700">Activa y Verificada</span>
          </div>
        </div>
      </div>

      {/* Cambio de contraseña */}
      <div className="bg-white rounded-lg shadow border border-gray-200 p-6">
        <div className="flex items-center space-x-2 border-b border-gray-200 pb-3 mb-4">
          <KeyRound className="w-5 h-5 text-blue-600" />
          <div>
            <h2 className="text-lg font-bold text-gray-800">Cambiar Contraseña</h2>
            <p className="text-xs text-gray-500">
              Define una nueva contraseña de acceso para tu cuenta en APPACREAM.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 bg-red-100 text-red-700 rounded text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-4 p-3 bg-green-100 text-green-700 rounded text-xs flex items-center space-x-2">
            <CheckCircle className="w-4 h-4 flex-shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleChangePassword} className="space-y-4 max-w-md text-xs">
          <div>
            <label className="block font-semibold text-gray-700 mb-1">Nueva Contraseña</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Mínimo 6 caracteres"
              required
              disabled={saving}
              className="w-full border rounded p-2.5 bg-white text-sm"
            />
          </div>

          <div>
            <label className="block font-semibold text-gray-700 mb-1">Confirmar Nueva Contraseña</label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repite la nueva contraseña"
              required
              disabled={saving}
              className="w-full border rounded p-2.5 bg-white text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded font-semibold cursor-pointer shadow-sm"
          >
            {saving ? 'Guardando...' : 'Actualizar Contraseña'}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-gray-100 flex items-start space-x-2 text-[11px] text-gray-500">
          <ShieldAlert className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
          <span>
            Si alguna vez olvidas tu contraseña antes de iniciar sesión, usa la opción <strong>"¿Olvidaste tu contraseña?"</strong> en la pantalla de ingreso para recibir un enlace de recuperación en tu correo.
          </span>
        </div>
      </div>
    </div>
  );
}