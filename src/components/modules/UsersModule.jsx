import React, { useEffect, useState } from 'react';
import { supabase } from '../../config/supabase';
import { createClient } from '@supabase/supabase-js';
import { UserPlus, CheckCircle, XCircle, AlertCircle, X, ShieldAlert } from 'lucide-react';

export default function UsersModule() {
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [currentUserId, setCurrentUserId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    roleId: '',
    password: ''
  });
  const [submitting, setSubmitting] = useState(false);

  const fetchData = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);

      const { data: { session } } = await supabase.auth.getSession();
      if (session) setCurrentUserId(session.user.id);

      const { data: profilesData, error: profilesError } = await supabase
        .from('profiles')
        .select(`
          id,
          first_name,
          last_name,
          email,
          is_active,
          role_id,
          roles (
            id,
            name
          )
        `)
        .order('email', { ascending: true });

      if (profilesError) throw profilesError;

      const { data: rolesData, error: rolesError } = await supabase
        .from('roles')
        .select('id, name, description');

      if (rolesError) throw rolesError;

      setUsers(profilesData || []);
      setRoles(rolesData || []);
    } catch (err) {
      console.error('Error al cargar datos:', err.message);
      setErrorMsg('No se pudieron cargar los usuarios del sistema.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleRoleChange = async (targetUser, newRoleId) => {
    if (targetUser.roles?.name === 'superadmin' || targetUser.id === currentUserId) {
      setErrorMsg('No es posible modificar el rol de una cuenta Superadmin activa.');
      return;
    }

    try {
      setErrorMsg(null);
      setSuccessMsg(null);

      const { error } = await supabase
        .from('profiles')
        .update({ role_id: newRoleId })
        .eq('id', targetUser.id);

      if (error) throw error;

      setSuccessMsg('Rol actualizado exitosamente.');
      fetchData();
    } catch (err) {
      console.error('Error al actualizar rol:', err.message);
      setErrorMsg('Error al actualizar el rol del usuario.');
    }
  };

  const handleToggleActive = async (targetUser) => {
    if (targetUser.roles?.name === 'superadmin' || targetUser.id === currentUserId) {
      setErrorMsg('No es posible desactivar una cuenta Superadmin.');
      return;
    }

    try {
      setErrorMsg(null);
      setSuccessMsg(null);

      const { error } = await supabase
        .from('profiles')
        .update({ is_active: !targetUser.is_active })
        .eq('id', targetUser.id);

      if (error) throw error;

      setSuccessMsg('Estado del usuario actualizado.');
      fetchData();
    } catch (err) {
      console.error('Error al cambiar estado:', err.message);
      setErrorMsg('No se pudo cambiar el estado del usuario.');
    }
  };

    const handleCreateUser = async (e) => {
        e.preventDefault();
        setSubmitting(true);
        setErrorMsg(null);
        setSuccessMsg(null);

        try {
        // Cliente temporal aislado que no genera conflictos ni advertencias en la consola
        const tempSupabase = createClient(
            import.meta.env.VITE_SUPABASE_URL,
            import.meta.env.VITE_SUPABASE_ANON_KEY,
            { 
            auth: { 
                persistSession: false, 
                autoRefreshToken: false,
                detectSessionInUrl: false,
                storage: {  // Desactiva el uso de localStorage para evitar la alerta de GoTrueClient
                getItem: () => null,
                setItem: () => {},
                removeItem: () => {}
                }
            } 
            }
        );

        const { data: authData, error: authError } = await tempSupabase.auth.signUp({
            email: formData.email,
            password: formData.password,
            options: {
            data: {
                first_name: formData.firstName,
                last_name: formData.lastName,
            }
            }
        });

        if (authError) {
            if (authError.message.includes('already registered')) {
            throw new Error('Este correo ya se encuentra registrado en el sistema.');
            }
            throw authError;
        }

        const userId = authData?.user?.id;

        if (userId) {
            const { error: profileError } = await supabase
            .from('profiles')
            .upsert({
                id: userId,
                first_name: formData.firstName,
                last_name: formData.lastName,
                email: formData.email,
                role_id: formData.roleId,
                is_active: true
            });

            if (profileError) throw profileError;
        }

        setSuccessMsg(`Usuario ${formData.email} registrado exitosamente.`);
        setShowModal(false);
        setFormData({ firstName: '', lastName: '', email: '', roleId: '', password: '' });
        fetchData();
        } catch (err) {
        console.error('Error al crear usuario:', err.message);
        setErrorMsg(err.message || 'Error al registrar el nuevo usuario.');
        } finally {
        setSubmitting(false);
        }
    };

  return (
    <div className="bg-white rounded-lg shadow border border-gray-200 p-6">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-xl font-bold text-gray-800">Gestión de Usuarios y Roles</h2>
          <p className="text-sm text-gray-500">Administra los accesos y privilegios del personal de APPACREAM.</p>
        </div>

        <button
          onClick={() => setShowModal(true)}
          className="flex items-center space-x-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2 rounded-md transition cursor-pointer shadow-sm"
        >
          <UserPlus className="w-4 h-4" />
          <span>Registrar Nuevo Usuario</span>
        </button>
      </div>

      {errorMsg && (
        <div className="mb-4 p-3 bg-red-100 text-red-700 rounded text-sm flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="mb-4 p-3 bg-green-100 text-green-700 rounded text-sm flex items-center space-x-2">
          <CheckCircle className="w-4 h-4 flex-shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center items-center py-12 text-gray-500 space-x-2">
          <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-600"></div>
          <span>Cargando usuarios...</span>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-600 uppercase tracking-wider">
                <th className="py-3 px-4">Usuario / Correo</th>
                <th className="py-3 px-4">Rol Actual</th>
                <th className="py-3 px-4 text-center">Estado</th>
                <th className="py-3 px-4 text-center">Acciones / Cambiar Rol</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 text-sm">
              {users.map((user) => {
                const isSuperAdminAccount = user.roles?.name === 'superadmin';
                const isSelf = user.id === currentUserId;
                const isProtected = isSuperAdminAccount || isSelf;

                return (
                  <tr key={user.id} className="hover:bg-gray-50 transition">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-gray-800">
                        {user.first_name || 'Sin nombre'} {user.last_name || ''} {isSelf && <span className="text-xs text-blue-600 font-normal">(Tú)</span>}
                      </p>
                      <p className="text-xs text-gray-500">{user.email}</p>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold uppercase ${
                        isSuperAdminAccount ? 'bg-purple-100 text-purple-800' : 'bg-blue-100 text-blue-800'
                      }`}>
                        {user.roles?.name || 'Sin rol'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      {user.is_active !== false ? (
                        <span className="inline-flex items-center text-xs font-semibold text-green-700 bg-green-50 px-2 py-1 rounded">
                          <CheckCircle className="w-3.5 h-3.5 mr-1" /> Activo
                        </span>
                      ) : (
                        <span className="inline-flex items-center text-xs font-semibold text-red-700 bg-red-50 px-2 py-1 rounded">
                          <XCircle className="w-3.5 h-3.5 mr-1" /> Inactivo
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {isProtected ? (
                        <span className="inline-flex items-center text-xs text-gray-400 bg-gray-100 px-3 py-1 rounded border border-gray-200">
                          <ShieldAlert className="w-3.5 h-3.5 mr-1 text-purple-600" /> Protegido
                        </span>
                      ) : (
                        <div className="flex justify-center items-center space-x-2">
                          <select 
                            value={user.role_id || ''}
                            onChange={(e) => handleRoleChange(user, e.target.value)}
                            className="text-xs border border-gray-300 rounded p-1.5 bg-white focus:ring-blue-500 focus:border-blue-500"
                          >
                            <option value="" disabled>Seleccionar rol</option>
                            {roles.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name.toUpperCase()}
                              </option>
                            ))}
                          </select>

                          <button
                            onClick={() => handleToggleActive(user)}
                            className={`text-xs px-2.5 py-1.5 rounded font-medium transition cursor-pointer ${
                              user.is_active !== false 
                                ? 'bg-red-50 text-red-600 hover:bg-red-100' 
                                : 'bg-green-50 text-green-600 hover:bg-green-100'
                            }`}
                          >
                            {user.is_active !== false ? 'Desactivar' : 'Activar'}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex justify-center items-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6 relative">
            <button
              onClick={() => setShowModal(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-lg font-bold text-gray-800 mb-4">Registrar Nuevo Usuario</h3>

            <form onSubmit={handleCreateUser} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Nombre</label>
                <input
                  type="text"
                  required
                  value={formData.firstName}
                  onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                  className="w-full border border-gray-300 rounded p-2 text-sm focus:ring-blue-500 focus:border-blue-500"
                  placeholder="Ej. Juan"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Apellido</label>
                <input
                  type="text"
                  required
                  value={formData.lastName}
                  onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                  className="w-full border border-gray-300 rounded p-2 text-sm focus:ring-blue-500 focus:border-blue-500"
                  placeholder="Ej. Pérez"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Correo Electrónico</label>
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full border border-gray-300 rounded p-2 text-sm focus:ring-blue-500 focus:border-blue-500"
                  placeholder="operario@appacream.com"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Rol Inicial</label>
                <select
                  required
                  value={formData.roleId}
                  onChange={(e) => setFormData({ ...formData, roleId: e.target.value })}
                  className="w-full border border-gray-300 rounded p-2 text-sm focus:ring-blue-500 focus:border-blue-500 bg-white"
                >
                  <option value="" disabled>Seleccione un rol</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name.toUpperCase()} - {r.description}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Contraseña Temporal</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  className="w-full border border-gray-300 rounded p-2 text-sm focus:ring-blue-500 focus:border-blue-500"
                  placeholder="••••••••"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 border border-gray-300 rounded text-sm text-gray-600 hover:bg-gray-50 font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-semibold cursor-pointer transition disabled:opacity-50"
                >
                  {submitting ? 'Guardando...' : 'Crear Usuario'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}