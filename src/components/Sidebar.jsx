import React, { useEffect, useState } from 'react';
import { supabase } from '../config/supabase';
import { 
  LayoutDashboard, 
  Users, 
  ShieldCheck, 
  Boxes, 
  Factory, 
  ClipboardList,
  Warehouse,
  PackageCheck,
  Contact2
} from 'lucide-react';

const ICON_MAP = {
  dashboard: LayoutDashboard,
  usuarios: Users,
  roles_permisos: ShieldCheck,
  almacen_insumos: Boxes,
  almacen_productos: PackageCheck,
  almacen_proveedores: Contact2,
  produccion: Factory,
  auditoria: ClipboardList,
};

export default function Sidebar({ activeTab, setActiveTab, userRole }) {
  const [modules, setModules] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadAllowedModules() {
      try {
        setLoading(true);

        if (userRole === 'superadmin') {
          const { data, error } = await supabase
            .from('modules')
            .select('*')
            .order('name', { ascending: true });

          if (!error && data) setModules(data);
        } else {
          const { data, error } = await supabase
            .from('role_permissions')
            .select(`
              can_read,
              modules!inner (
                id,
                name,
                description
              )
            `)
            .eq('can_read', true);

          if (!error && data) {
            const allowed = data.map((item) => item.modules);
            setModules(allowed);
          }
        }
      } catch (err) {
        console.error('Error al cargar módulos:', err);
      } finally {
        setLoading(false);
      }
    }

    if (userRole) loadAllowedModules();
  }, [userRole]);

  return (
    <aside className="w-64 bg-slate-900 text-white min-h-screen p-4 flex flex-col justify-between shadow-lg">
      <div>
        <div className="mb-8 p-2 text-center border-b border-slate-700">
          <h2 className="text-xl font-extrabold tracking-wider text-blue-400">APPACREAM</h2>
          <p className="text-xs text-slate-400">Sistema Lácteo Integral</p>
        </div>

        <nav className="space-y-1">
          {loading ? (
            <p className="text-xs text-slate-500 p-2">Cargando menú...</p>
          ) : (
            modules.map((mod) => {
              const IconComponent = ICON_MAP[mod.name] || LayoutDashboard;
              const isActive = activeTab === mod.name;

              // Formatear nombres bonitos para el menú
              const formattedName = mod.name
                .replace('almacen_', 'Almacén: ')
                .replace('_', ' ');

              return (
                <button
                  key={mod.id || mod.name}
                  onClick={() => setActiveTab(mod.name)}
                  className={`w-full flex items-center space-x-3 px-4 py-3 rounded-lg text-sm font-medium transition duration-150 cursor-pointer ${
                    isActive 
                      ? 'bg-blue-600 text-white shadow' 
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <IconComponent className="w-5 h-5 text-blue-400 flex-shrink-0" />
                  <span className="capitalize text-left truncate">{formattedName}</span>
                </button>
              );
            })
          )}
        </nav>
      </div>

      <div className="text-xs text-slate-500 text-center py-2 border-t border-slate-800">
        Versión 1.0.0
      </div>
    </aside>
  );
}