import React, { useEffect, useState } from 'react';
import { supabase } from '../config/supabase';
import Sidebar from './Sidebar';
import UsersModule from './modules/UsersModule';
import RolesPermissionsModule from './modules/RolesPermissionsModule';
import AlmacenModule from './modules/AlmacenModule';
import ProductionModule from './modules/ProductionModule';
import AuditoriaModule from './modules/AuditoriaModule';
import ReportesModule from './modules/ReportesModule';
import AccountSettingsModule from './modules/AccountSettingsModule';
import VentasModule from './modules/VentasModule';
import {
  Boxes,
  PackageCheck,
  Contact2,
  Factory,
  FileDown,
  ClipboardList,
  AlertTriangle,
  Settings,
  ArrowRight,
  ShoppingBag,
  Store,
  Tag,
  ClipboardCheck,
  Menu
} from 'lucide-react';

export default function Dashboard({ session }) {
  const [profile, setProfile] = useState(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const [stats, setStats] = useState({
    rawMaterialsCount: 0,
    lowStockCount: 0,
    finishedProductsCount: 0,
    suppliersCount: 0,
    activeProductionsCount: 0
  });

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

  useEffect(() => {
    async function loadDashboardSummary() {
      if (activeTab !== 'dashboard') return;
      try {
        const [{ data: rm }, { data: fp }, { data: sp }, { data: pr }] = await Promise.all([
          supabase.from('raw_materials').select('id, stock, min_stock'),
          supabase.from('finished_products').select('id'),
          supabase.from('suppliers').select('id'),
          supabase.from('productions').select('id, status')
        ]);

        const rawList = rm || [];
        const lowCount = rawList.filter(
          (item) => Number(item.stock || 0) <= Number(item.min_stock || 0)
        ).length;
        const activeProds = (pr || []).filter((p) => p.status !== 'CONFIRMADA').length;

        setStats({
          rawMaterialsCount: rawList.length,
          lowStockCount: lowCount,
          finishedProductsCount: (fp || []).length,
          suppliersCount: (sp || []).length,
          activeProductionsCount: activeProds
        });
      } catch (err) {
        console.warn('No se pudo cargar resumen del dashboard:', err?.message || err);
      }
    }

    loadDashboardSummary();
  }, [activeTab]);

  const handleLogout = () => supabase.auth.signOut();

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-100 text-slate-600 font-semibold px-4 text-center">
        Cargando sistema...
      </div>
    );
  }

  const quickCards = [
    {
      tab: 'almacen_insumos',
      title: 'Almacén: Insumos y MP',
      desc: `${stats.rawMaterialsCount} artículos registrados (${stats.lowStockCount} en alerta de mínimo).`,
      icon: Boxes,
      accent: 'text-blue-600 bg-blue-50'
    },
    {
      tab: 'almacen_productos',
      title: 'Almacén: Productos Terminados',
      desc: `${stats.finishedProductsCount} productos terminados y control de lotes.`,
      icon: PackageCheck,
      accent: 'text-emerald-600 bg-emerald-50'
    },
    {
      tab: 'almacen_proveedores',
      title: 'Proveedores',
      desc: `${stats.suppliersCount} proveedores registrados y estado sanitario.`,
      icon: Contact2,
      accent: 'text-indigo-600 bg-indigo-50'
    },
    {
      tab: 'produccion',
      title: 'Producción y Recetarios',
      desc: `${stats.activeProductionsCount} orden(es) en curso o planificadas.`,
      icon: Factory,
      accent: 'text-amber-600 bg-amber-50'
    },
    {
      tab: 'ventas_consignador',
      title: 'Mi Consignación',
      desc: 'Stock asignado y registro rápido de ventas del consignador.',
      icon: ShoppingBag,
      accent: 'text-cyan-700 bg-cyan-50'
    },
    {
      tab: 'ventas_control_consignacion',
      title: 'Control Consignaciones',
      desc: 'Entrega por lote, seguimiento de consignadores y estado de pagos.',
      icon: ClipboardCheck,
      accent: 'text-sky-700 bg-sky-50'
    },
    {
      tab: 'ventas_directas',
      title: 'Venta Directa',
      desc: 'Ventas directas mayoristas y minoristas desde almacén.',
      icon: Store,
      accent: 'text-teal-700 bg-teal-50'
    },
    {
      tab: 'ventas_precios',
      title: 'Lista de Precios',
      desc: 'Precios por Bs. o % de utilidad sobre costo de producción.',
      icon: Tag,
      accent: 'text-rose-700 bg-rose-50'
    },
    {
      tab: 'reportes',
      title: 'Reportes PDF (Carta)',
      desc: 'Exportación personalizada por módulo, fechas, persona y rol.',
      icon: FileDown,
      accent: 'text-purple-600 bg-purple-50'
    },
    {
      tab: 'auditoria',
      title: 'Auditoría Universal',
      desc: 'Trazabilidad completa de acciones y movimientos en el sistema.',
      icon: ClipboardList,
      accent: 'text-slate-700 bg-slate-100'
    }
  ];

  const headerTitle =
    activeTab === 'configuracion'
      ? 'Configuración de Cuenta'
      : activeTab === 'ventas_consignador'
      ? 'Mi Consignación'
      : activeTab === 'ventas_control_consignacion'
      ? 'Control Consignaciones'
      : activeTab === 'ventas_directas'
      ? 'Venta Directa'
      : activeTab === 'ventas_precios'
      ? 'Lista de Precios'
      : activeTab.replace('almacen_', 'Almacén: ').replace('_', ' ');

  return (
    <div className="flex min-h-screen w-full overflow-x-hidden bg-gray-100">
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        userRole={profile?.roles?.name}
        mobileOpen={mobileMenuOpen}
        setMobileOpen={setMobileMenuOpen}
      />

      <main className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white shadow-sm border-b border-gray-200 px-4 py-3 md:px-8 md:py-4 flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-3">
          <div className="flex items-center space-x-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 rounded-lg border border-gray-300 bg-gray-50 text-gray-800 hover:bg-gray-100 cursor-pointer shrink-0"
              aria-label="Abrir menú"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-lg md:text-xl font-bold text-gray-800 capitalize truncate">
              Pestaña: {headerTitle}
            </h1>
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 sm:gap-3">
            <div className="text-left sm:text-right min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-gray-800 truncate">
                {profile?.first_name} {profile?.last_name}
              </p>
              <span className="inline-block text-[10px] sm:text-xs font-bold uppercase bg-blue-100 text-blue-700 px-2 py-0.5 rounded">
                {profile?.roles?.name || 'Sin rol'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('configuracion')}
                className={`inline-flex items-center space-x-1.5 text-xs sm:text-sm px-2.5 sm:px-3 py-2 rounded border transition cursor-pointer font-medium ${
                  activeTab === 'configuracion'
                    ? 'bg-slate-800 text-white border-slate-800'
                    : 'bg-white hover:bg-gray-50 text-gray-700 border-gray-300'
                }`}
                title="Configuración de cuenta y contraseña"
              >
                <Settings className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Configuración</span>
              </button>

              <button
                type="button"
                onClick={handleLogout}
                className="bg-red-500 hover:bg-red-600 text-white text-xs sm:text-sm px-3 sm:px-4 py-2 rounded transition cursor-pointer font-medium whitespace-nowrap"
              >
                Cerrar Sesión
              </button>
            </div>
          </div>
        </header>

        <section className="p-4 sm:p-6 md:p-8 flex-1 min-w-0">
          {activeTab === 'dashboard' && (
            <div className="space-y-5 md:space-y-6">
              <div className="bg-white rounded-lg shadow p-4 sm:p-6 border border-gray-200 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div className="min-w-0 max-w-full">
                  <h2 className="text-base sm:text-lg font-bold text-gray-800">
                    Panel General APPACREAM
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5 break-all sm:break-normal">
                    Sesión activa: <strong>{profile?.email || session?.user?.email}</strong> · Rol:{' '}
                    <strong>{profile?.roles?.name || 'Sin rol'}</strong>
                  </p>
                </div>

                {stats.lowStockCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('almacen_insumos')}
                    className="inline-flex items-center space-x-2 bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer hover:bg-amber-100 shrink-0"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{stats.lowStockCount} insumo(s) en stock mínimo o agotado</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {quickCards.map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.tab}
                      type="button"
                      onClick={() => setActiveTab(card.tab)}
                      className="text-left bg-white rounded-lg shadow-sm hover:shadow border border-gray-200 p-4 sm:p-5 transition cursor-pointer flex flex-col justify-between group min-w-0"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <span className={`p-2.5 rounded-lg ${card.accent}`}>
                            <Icon className="w-5 h-5" />
                          </span>
                          <ArrowRight className="w-4 h-4 text-gray-400 group-hover:text-blue-600 transition shrink-0" />
                        </div>
                        <h3 className="text-sm font-bold text-gray-800">{card.title}</h3>
                        <p className="text-xs text-gray-500 mt-1">{card.desc}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'usuarios' && <UsersModule />}

          {activeTab === 'roles_permisos' && <RolesPermissionsModule />}

          {(activeTab === 'almacen_insumos' ||
            activeTab === 'almacen_productos' ||
            activeTab === 'almacen_proveedores') && <AlmacenModule subTab={activeTab} />}

          {activeTab === 'produccion' && (
            <ProductionModule userEmail={session?.user?.email || profile?.email || ''} />
          )}

          {(activeTab === 'ventas_consignador' ||
            activeTab === 'ventas_control_consignacion' ||
            activeTab === 'ventas_directas' ||
            activeTab === 'ventas_precios') && (
            <VentasModule
              subTab={activeTab}
              userId={session?.user?.id || null}
              userEmail={session?.user?.email || profile?.email || ''}
              userRole={profile?.roles?.name || ''}
            />
          )}

          {activeTab === 'auditoria' && <AuditoriaModule />}

          {activeTab === 'reportes' && (
            <ReportesModule
              userId={session?.user?.id || null}
              userEmail={session?.user?.email || profile?.email || ''}
              userRole={profile?.roles?.name || 'SUPERADMIN'}
            />
          )}

          {activeTab === 'configuracion' && (
            <AccountSettingsModule
              userId={session?.user?.id || null}
              profile={profile}
              userEmail={session?.user?.email || profile?.email || ''}
            />
          )}
        </section>
      </main>
    </div>
  );
}