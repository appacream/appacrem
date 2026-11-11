import React, { useEffect, useState } from 'react';
import { supabase } from '../config/supabase';
import Sidebar from './Sidebar';
import UsersModule from './modules/UsersModule';
import RolesPermissionsModule from './modules/RolesPermissionsModule';
import AlmacenModule from './modules/AlmacenModule';

export default function Dashboard({ session }) {
  const [profile, setProfile] = useState(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadProfile() {
      try {
        setLoading(true);
        const { data } = await supabase
          .from('profiles')
          .select(`
            *,
            roles (
              name,
              description
            )
          `)
          .eq('id', session.user.id)
          .maybeSingle();

        if (data) setProfile(data);
      } catch (err) {
        console.error('Error al cargar perfil:', err);
      } finally {
        setLoading(false);
      }
    }

    if (session?.user?.id) loadProfile();
  }, [session]);

  const handleLogout = () => supabase.auth.signOut();

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-100 text-slate-600 font-semibold">
        Cargando sistema...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-gray-100">
      {/* Sidebar dinámico por Rol */}
      <Sidebar 
        activeTab={activeTab} 
        setActiveTab={setActiveTab} 
        userRole={profile?.roles?.name} 
      />

      {/* Área de contenido principal */}
      <main className="flex-1 flex flex-col">
        {/* Header Superior */}
        <header className="bg-white shadow-sm border-b border-gray-200 px-8 py-4 flex justify-between items-center">
          <div>
            <h1 className="text-xl font-bold text-gray-800 capitalize">
              Pestaña: {activeTab.replace('almacen_', 'Almacén: ').replace('_', ' ')}
            </h1>
          </div>
          <div className="flex items-center space-x-4">
            <div className="text-right">
              <p className="text-sm font-semibold text-gray-800">{profile?.first_name} {profile?.last_name}</p>
              <span className="text-xs font-bold uppercase bg-blue-100 text-blue-700 px-2 py-0.5 rounded">
                {profile?.roles?.name || 'Sin rol'}
              </span>
            </div>
            <button 
              onClick={handleLogout}
              className="bg-red-500 hover:bg-red-600 text-white text-sm px-4 py-2 rounded transition cursor-pointer font-medium"
            >
              Cerrar Sesión
            </button>
          </div>
        </header>

        {/* Contenido Dinámico según la pestaña activa */}
        <section className="p-8 flex-1">
          {activeTab === 'dashboard' && (
            <div className="bg-white rounded-lg shadow p-6 border border-gray-200">
              <h2 className="text-lg font-bold text-gray-800 mb-2">Resumen General APPACREAM</h2>
              <p className="text-gray-600 mb-4">Bienvenido al sistema automatizado de gestión.</p>
              <div className="bg-blue-50 border border-blue-200 p-4 rounded text-blue-900 text-sm">
                <p><strong>Usuario Activo:</strong> {profile?.email}</p>
                <p><strong>Nivel de Acceso:</strong> Acceso total de administración y auditoría.</p>
              </div>
            </div>
          )}

          {activeTab === 'usuarios' && (
            <UsersModule />
          )}

          {activeTab === 'roles_permisos' && (
            <RolesPermissionsModule />
          )}

          {/* Submódulos de Almacén: Insumos, Productos Terminados y Proveedores */}
          {(activeTab === 'almacen_insumos' || activeTab === 'almacen_productos' || activeTab === 'almacen_proveedores') && (
            <AlmacenModule subTab={activeTab} />
          )}

          {activeTab === 'produccion' && (
            <div className="bg-white rounded-lg shadow p-6 border border-gray-200">
              <h2 className="text-lg font-bold text-gray-800 mb-2">Registro de Producción</h2>
              <p className="text-gray-500">Registro operativo diario de recolección de leche.</p>
            </div>
          )}

          {activeTab === 'auditoria' && (
            <div className="bg-white rounded-lg shadow p-6 border border-gray-200">
              <h2 className="text-lg font-bold text-gray-800 mb-2">Logs de Auditoría</h2>
              <p className="text-gray-500">Registro inalterable de cada acción realizada en la base de datos.</p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}