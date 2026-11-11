import React, { useEffect, useState } from 'react';
import { supabase } from '../../config/supabase';
import { ShieldCheck, Save, AlertCircle, CheckCircle, PlusCircle } from 'lucide-react';

export default function RolesPermissionsModule() {
  const [roles, setRoles] = useState([]);
  const [modules, setModules] = useState([]);
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [permissions, setPermissions] = useState({}); // { [moduleId]: { can_read, can_create, can_update, can_delete } }
  
  // Estado para crear un nuevo rol
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [showNewRoleForm, setShowNewRoleForm] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  // Cargar roles y módulos base
  const fetchData = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);

      const { data: rolesData, error: rolesError } = await supabase
        .from('roles')
        .select('*')
        .order('name', { ascending: true });

      if (rolesError) throw rolesError;

      const { data: modulesData, error: modulesError } = await supabase
        .from('modules')
        .select('*')
        .order('name', { ascending: true });

      if (modulesError) throw modulesError;

      setRoles(rolesData || []);
      setModules(modulesData || []);

      if (rolesData && rolesData.length > 0 && !selectedRoleId) {
        setSelectedRoleId(rolesData[0].id);
      }
    } catch (err) {
      console.error('Error al cargar datos de roles/permisos:', err.message);
      setErrorMsg('No se pudieron cargar los roles y módulos.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Cargar permisos cuando cambia el rol seleccionado
  useEffect(() => {
    async function loadRolePermissions() {
      if (!selectedRoleId) return;

      try {
        const { data, error } = await supabase
          .from('role_permissions')
          .select('*')
          .eq('role_id', selectedRoleId);

        if (error) throw error;

        // Mapear a un objeto de acceso rápido
        const permMap = {};
        data.forEach((p) => {
          permMap[p.module_id] = {
            can_read: p.can_read,
            can_create: p.can_create,
            can_update: p.can_update,
            can_delete: p.can_delete,
          };
        });

        setPermissions(permMap);
      } catch (err) {
        console.error('Error al cargar permisos del rol:', err.message);
      }
    }

    loadRolePermissions();
  }, [selectedRoleId]);

  // Manejar cambio en los checkboxes
  const handleCheckboxChange = (moduleId, permissionField) => {
    setPermissions((prev) => {
      const currentModulePerms = prev[moduleId] || {
        can_read: false,
        can_create: false,
        can_update: false,
        can_delete: false,
      };

      return {
        ...prev,
        [moduleId]: {
          ...currentModulePerms,
          [permissionField]: !currentModulePerms[permissionField],
        },
      };
    });
  };

  // Guardar cambios de permisos
  const handleSavePermissions = async () => {
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const upsertData = modules.map((mod) => {
        const perms = permissions[mod.id] || {
          can_read: false,
          can_create: false,
          can_update: false,
          can_delete: false,
        };

        return {
          role_id: selectedRoleId,
          module_id: mod.id,
          can_read: perms.can_read,
          can_create: perms.can_create,
          can_update: perms.can_update,
          can_delete: perms.can_delete,
        };
      });

      const { error } = await supabase
        .from('role_permissions')
        .upsert(upsertData, { onConflict: 'role_id,module_id' });

      if (error) throw error;

      setSuccessMsg('Permisos actualizados correctamente.');
    } catch (err) {
      console.error('Error al guardar permisos:', err.message);
      setErrorMsg('Error al guardar los cambios de permisos.');
    } finally {
      setSaving(false);
    }
  };

  // Crear un nuevo rol personalizado (ej: Almacenero, Contador)
  const handleCreateRole = async (e) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const formattedName = newRoleName.trim().toLowerCase();
      if (!formattedName) return;

      const { data, error } = await supabase
        .from('roles')
        .insert({ name: formattedName, description: newRoleDesc })
        .select()
        .single();

      if (error) throw error;

      setSuccessMsg(`Rol '${formattedName}' creado exitosamente.`);
      setNewRoleName('');
      setNewRoleDesc('');
      setShowNewRoleForm(false);
      fetchData();
      if (data) setSelectedRoleId(data.id);
    } catch (err) {
      console.error('Error al crear rol:', err.message);
      setErrorMsg(err.message || 'No se pudo crear el rol (puede que ya exista).');
    }
  };

  const selectedRoleObj = roles.find((r) => r.id === selectedRoleId);
  const isSuperAdminRole = selectedRoleObj?.name === 'superadmin';

  return (
    <div className="bg-white rounded-lg shadow border border-gray-200 p-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-800">Configuración de Roles y Permisos</h2>
          <p className="text-sm text-gray-500">Define qué acciones puede realizar cada rol en los submódulos de APPACREAM.</p>
        </div>

        <button
          onClick={() => setShowNewRoleForm(!showNewRoleForm)}
          className="flex items-center space-x-2 bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold px-4 py-2 rounded-md transition cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" />
          <span>{showNewRoleForm ? 'Cancelar' : 'Crear Nuevo Rol'}</span>
        </button>
      </div>

      {/* Formulario para crear nuevo rol */}
      {showNewRoleForm && (
        <form onSubmit={handleCreateRole} className="mb-6 bg-slate-50 border border-slate-200 p-4 rounded-lg space-y-3">
          <h3 className="text-sm font-bold text-slate-700">Registrar un nuevo rol en el sistema</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Nombre del Rol (Ej. almacenero)</label>
              <input
                type="text"
                required
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                className="w-full border border-gray-300 rounded p-2 text-sm bg-white"
                placeholder="almacenero"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Descripción</label>
              <input
                type="text"
                value={newRoleDesc}
                onChange={(e) => setNewRoleDesc(e.target.value)}
                className="w-full border border-gray-300 rounded p-2 text-sm bg-white"
                placeholder="Acceso exclusivo al control de inventarios e insumos"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-4 py-2 rounded transition cursor-pointer"
            >
              Guardar Nuevo Rol
            </button>
          </div>
        </form>
      )}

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
          <span>Cargando matriz de permisos...</span>
        </div>
      ) : (
        <div>
          {/* Selector de Rol */}
          <div className="mb-6 flex items-center space-x-4 bg-blue-50 border border-blue-200 p-4 rounded-lg">
            <label className="text-sm font-bold text-blue-900">Seleccionar Rol a Configurar:</label>
            <select
              value={selectedRoleId}
              onChange={(e) => setSelectedRoleId(e.target.value)}
              className="border border-blue-300 rounded p-2 text-sm bg-white font-semibold text-blue-900 focus:ring-blue-500 focus:border-blue-500"
            >
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name.toUpperCase()} {r.description ? `- ${r.description}` : ''}
                </option>
              ))}
            </select>
          </div>

          {isSuperAdminRole && (
            <div className="mb-4 p-3 bg-purple-50 border border-purple-200 text-purple-800 rounded text-xs flex items-center space-x-2">
              <ShieldCheck className="w-4 h-4 flex-shrink-0 text-purple-600" />
              <span>El rol <strong>SUPERADMIN</strong> cuenta con privilegios totales absolutos e inalterables por defecto en todos los módulos.</span>
            </div>
          )}

          {/* Tabla de Matriz de Permisos */}
          <div className="overflow-x-auto border border-gray-200 rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-600 uppercase tracking-wider">
                  <th className="py-3 px-4">Módulo / Submódulo</th>
                  <th className="py-3 px-4 text-center">Lectura (Ver)</th>
                  <th className="py-3 px-4 text-center">Creación (Insertar)</th>
                  <th className="py-3 px-4 text-center">Edición (Actualizar)</th>
                  <th className="py-3 px-4 text-center">Eliminación (Borrar)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 text-sm">
                {modules.map((mod) => {
                  const modPerms = permissions[mod.id] || {
                    can_read: false,
                    can_create: false,
                    can_update: false,
                    can_delete: false,
                  };

                  const formattedName = mod.name
                    .replace('almacen_', 'Almacén: ')
                    .replace('_', ' ');

                  return (
                    <tr key={mod.id} className="hover:bg-gray-50 transition">
                      <td className="py-3 px-4">
                        <p className="font-bold text-gray-800 capitalize">{formattedName}</p>
                        <p className="text-xs text-gray-500">{mod.description}</p>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <input
                          type="checkbox"
                          checked={isSuperAdminRole || modPerms.can_read}
                          disabled={isSuperAdminRole}
                          onChange={() => handleCheckboxChange(mod.id, 'can_read')}
                          className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                        />
                      </td>
                      <td className="py-3 px-4 text-center">
                        <input
                          type="checkbox"
                          checked={isSuperAdminRole || modPerms.can_create}
                          disabled={isSuperAdminRole}
                          onChange={() => handleCheckboxChange(mod.id, 'can_create')}
                          className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                        />
                      </td>
                      <td className="py-3 px-4 text-center">
                        <input
                          type="checkbox"
                          checked={isSuperAdminRole || modPerms.can_update}
                          disabled={isSuperAdminRole}
                          onChange={() => handleCheckboxChange(mod.id, 'can_update')}
                          className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                        />
                      </td>
                      <td className="py-3 px-4 text-center">
                        <input
                          type="checkbox"
                          checked={isSuperAdminRole || modPerms.can_delete}
                          disabled={isSuperAdminRole}
                          onChange={() => handleCheckboxChange(mod.id, 'can_delete')}
                          className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {!isSuperAdminRole && (
            <div className="mt-6 flex justify-end">
              <button
                onClick={handleSavePermissions}
                disabled={saving}
                className="flex items-center space-x-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-6 py-2.5 rounded-lg transition cursor-pointer shadow disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Guardando permisos...' : 'Guardar Cambios de Permisos'}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}