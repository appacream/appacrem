import React, { useEffect, useState } from 'react';
import { supabase } from '../config/supabase';
import {
  LayoutDashboard,
  Users,
  ShieldCheck,
  Boxes,
  Factory,
  ClipboardList,
  PackageCheck,
  Contact2,
  FileDown,
  ShoppingBag,
  Store,
  Tag,
  ClipboardCheck,
  X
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
  reportes: FileDown,
  ventas_consignador: ShoppingBag,
  ventas_control_consignacion: ClipboardCheck,
  ventas_directas: Store,
  ventas_precios: Tag
};

const FALLBACK_MODULES = [
  { id: 'dashboard', name: 'dashboard' },
  { id: 'almacen_insumos', name: 'almacen_insumos' },
  { id: 'almacen_productos', name: 'almacen_productos' },
  { id: 'almacen_proveedores', name: 'almacen_proveedores' },
  { id: 'produccion', name: 'produccion' },
  { id: 'ventas_consignador', name: 'ventas_consignador' },
  { id: 'ventas_control_consignacion', name: 'ventas_control_consignacion' },
  { id: 'ventas_directas', name: 'ventas_directas' },
  { id: 'ventas_precios', name: 'ventas_precios' },
  { id: 'reportes', name: 'reportes' },
  { id: 'auditoria', name: 'auditoria' },
  { id: 'roles_permisos', name: 'roles_permisos' },
  { id: 'usuarios', name: 'usuarios' }
];

const HIDDEN_MODULES = new Set(['inventario', 'ventas', 'ventas_consignacion']);

function formatModuleLabel(modKey) {
  if (modKey === 'ventas_consignador') return 'Mi Consignación';
  if (modKey === 'ventas_control_consignacion') return 'Control Consignaciones';
  if (modKey === 'ventas_directas') return 'Venta Directa';
  if (modKey === 'ventas_precios') return 'Lista de Precios';
  return modKey.replace('almacen_', 'Almacén: ').replace('_', ' ');
}

export default function Sidebar({
  activeTab,
  setActiveTab,
  userRole,
  mobileOpen = false,
  setMobileOpen = () => {}
}) {
  const [modules, setModules] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadAllowedModules() {
      try {
        setLoading(true);
        const normalizedRole = String(userRole || '').trim().toLowerCase();
        const isSuperAdmin =
          normalizedRole === 'superadmin' ||
          normalizedRole === 'super_admin' ||
          normalizedRole === 'admin';

        let rawList = [];

        if (isSuperAdmin) {
          const { data, error } = await supabase
            .from('modules')
            .select('*')
            .order('name', { ascending: true });

          const baseList = !error && data && data.length > 0 ? data : FALLBACK_MODULES;
          const existingNames = new Set(baseList.map((m) => String(m.name || '').toLowerCase()));
          const extraNeeded = FALLBACK_MODULES.filter(
            (fm) => !existingNames.has(String(fm.name).toLowerCase())
          );
          rawList = [...baseList, ...extraNeeded];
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

          if (!error && data && data.length > 0) {
            rawList = data.map((item) => item.modules).filter(Boolean);
          } else {
            rawList = FALLBACK_MODULES;
          }
        }

        const filtered = rawList.filter(
          (m) => !HIDDEN_MODULES.has(String(m.name || '').trim().toLowerCase())
        );
        setModules(filtered);
      } catch (err) {
        console.error('Error al cargar módulos:', err);
        setModules(FALLBACK_MODULES);
      } finally {
        setLoading(false);
      }
    }

    if (userRole) {
      loadAllowedModules();
    } else {
      setModules(FALLBACK_MODULES);
      setLoading(false);
    }
  }, [userRole]);

  const handleSelectTab = (modKey) => {
    setActiveTab(modKey);
    setMobileOpen(false);
  };

  return (
    <>
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 bg-slate-950/60 z-30 md:hidden"
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed md:static inset-y-0 left-0 z-40 w-64 shrink-0 bg-slate-900 text-white min-h-screen p-4 flex flex-col justify-between shadow-lg transform transition-transform duration-200 ease-out ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div>
          <div className="mb-6 p-2 text-center border-b border-slate-700 relative">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="md:hidden absolute right-1 top-1 p-1.5 text-slate-400 hover:text-white rounded cursor-pointer"
              aria-label="Cerrar menú"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-xl font-extrabold tracking-wider text-blue-400">APPACREAM</h2>
            <p className="text-xs text-slate-400">Sistema Lácteo Integral</p>
          </div>

          <nav className="space-y-1">
            {loading ? (
              <p className="text-xs text-slate-500 p-2">Cargando menú...</p>
            ) : (
              modules.map((mod) => {
                const modKey = String(mod.name || '').toLowerCase();
                const IconComponent = ICON_MAP[modKey] || LayoutDashboard;
                const isActive = activeTab === modKey;

                return (
                  <button
                    key={mod.id || modKey}
                    type="button"
                    onClick={() => handleSelectTab(modKey)}
                    className={`w-full flex items-center space-x-3 px-4 py-2.5 rounded-lg text-sm font-medium transition duration-150 cursor-pointer ${
                      isActive
                        ? 'bg-blue-600 text-white shadow'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <IconComponent className="w-5 h-5 text-blue-400 shrink-0" />
                    <span className="capitalize text-left truncate">{formatModuleLabel(modKey)}</span>
                  </button>
                );
              })
            )}
          </nav>
        </div>

        <div className="text-xs text-slate-500 text-center py-2 border-t border-slate-800 mt-4">
          Versión 1.0.0
        </div>
      </aside>
    </>
  );
}