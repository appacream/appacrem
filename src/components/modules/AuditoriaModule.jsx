import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../config/supabase';
import { ShieldCheck, Search, RotateCcw, Clock, User, Layers } from 'lucide-react';

export default function AuditoriaModule() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);

  const [filterUser, setFilterUser] = useState('');
  const [filterRole, setFilterRole] = useState('');
  const [filterModule, setFilterModule] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [filterTimeFrom, setFilterTimeFrom] = useState('');
  const [filterTimeTo, setFilterTimeTo] = useState('');
  const [searchText, setSearchText] = useState('');

  const loadAllAuditData = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);

      // Cargar perfiles para mapear user_id -> email y rol real
      const { data: profData } = await supabase
        .from('profiles')
        .select('id, email, first_name, last_name, roles(name)');

      const profileMap = new Map(
        (profData || []).map((p) => [
          p.id,
          {
            email: p.email || `${p.first_name || ''} ${p.last_name || ''}`.trim() || p.id,
            role: p.roles?.name || 'USUARIO'
          }
        ])
      );

      const combined = [];

      // 1. Tabla audit_logs (triggers + eventos de reportes, CSV, etc.)
      const { data: auditData, error: audErr } = await supabase
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(350);

      if (audErr) throw audErr;

      for (const a of auditData || []) {
        const prof = a.user_id ? profileMap.get(a.user_id) : null;
        const nd = a.new_data && typeof a.new_data === 'object' ? a.new_data : {};
        const od = a.old_data && typeof a.old_data === 'object' ? a.old_data : {};

        const email = nd.user_email || prof?.email || (a.user_id ? a.user_id.slice(0, 8) : 'sistema');
        const role = nd.role || prof?.role || 'SISTEMA';
        const moduleName = (a.table_name || 'GENERAL').toUpperCase();

        let summaryText = nd.summary || '';
        if (!summaryText) {
          const previewObj = Object.keys(nd).length > 0 ? nd : od;
          const keys = Object.keys(previewObj).filter((k) => !['password', 'token'].includes(k));
          if (keys.length > 0) {
            summaryText = keys
              .slice(0, 4)
              .map((k) => `${k}: ${typeof previewObj[k] === 'object' ? JSON.stringify(previewObj[k]) : previewObj[k]}`)
              .join(' · ');
          } else if (a.record_id) {
            summaryText = `Registro ID: ${a.record_id}`;
          } else {
            summaryText = '-';
          }
        }

        combined.push({
          id: `aud-${a.id}`,
          created_at: a.created_at,
          user_email: email,
          role: String(role).toUpperCase(),
          module: moduleName,
          action: a.action || 'EVENTO',
          summary: summaryText
        });
      }

      // 2. Kardex de Insumos / Materia Prima
      const { data: invMovs } = await supabase
        .from('inventory_movements')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);

      for (const m of invMovs || []) {
        combined.push({
          id: `inv-${m.id}`,
          created_at: m.created_at,
          user_email: m.user_email || 'sistema',
          role: 'ALMACEN',
          module: 'INVENTARIO_MP',
          action: m.movement_type || 'MOVIMIENTO',
          summary: `Doc ${m.document_number || '-'} · Lote ${m.lot_number || '-'} · ${m.quantity} ${m.unit || ''} (Bs. ${Number(m.total_price || 0).toFixed(2)}) ${m.notes ? '— ' + m.notes : ''}`
        });
      }

      // 3. Movimientos de Productos Terminados
      const { data: prodMovs } = await supabase
        .from('finished_products_movements')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);

      for (const pm of prodMovs || []) {
        combined.push({
          id: `fp-${pm.id}`,
          created_at: pm.created_at,
          user_email: pm.user_email || 'sistema',
          role: 'ALMACEN',
          module: 'PRODUCTOS_TERMINADOS',
          action: pm.movement_type || 'MOVIMIENTO',
          summary: `Lote ${pm.lot_number || '-'} · ${pm.quantity} ${pm.unit || ''} · Destino: ${pm.destination || '-'} (${pm.status || ''}) ${pm.notes ? '— ' + pm.notes : ''}`
        });
      }

      // 4. Órdenes de Producción
      const { data: prods } = await supabase
        .from('productions')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(150);

      for (const p of prods || []) {
        combined.push({
          id: `pr-${p.id}`,
          created_at: p.created_at || `${p.production_date}T00:00:00`,
          user_email: p.confirmed_by || p.created_by || 'sistema',
          role: 'PRODUCCION',
          module: 'PRODUCCION',
          action: `ORDEN_${p.status || 'REGISTRADA'}`,
          summary: `${p.production_code} · ${p.product_name} · Previsto: ${Number(p.planned_total_qty || 0).toFixed(2)} ${p.total_unit || ''} · Real: ${Number(p.actual_total_qty || 0).toFixed(2)} ${p.total_unit || ''}`
        });
      }

      combined.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      setLogs(combined);
    } catch (err) {
      console.error('Error cargando auditoría:', err?.message || err);
      setErrorMsg('No se pudieron cargar los registros de auditoría.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllAuditData();
  }, []);

  const uniqueUsers = useMemo(
    () => Array.from(new Set(logs.map((l) => l.user_email).filter(Boolean))).sort(),
    [logs]
  );

  const uniqueRoles = useMemo(
    () => Array.from(new Set(logs.map((l) => l.role).filter(Boolean))).sort(),
    [logs]
  );

  const uniqueModules = useMemo(
    () => Array.from(new Set(logs.map((l) => l.module).filter(Boolean))).sort(),
    [logs]
  );

  const filteredLogs = useMemo(() => {
    return logs.filter((item) => {
      const dt = item.created_at ? new Date(item.created_at) : null;
      const validDate = dt && !Number.isNaN(dt.getTime());

      const yyyyMmDd = validDate ? dt.toISOString().slice(0, 10) : '';
      const hhMm = validDate
        ? `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`
        : '';

      if (filterUser && item.user_email.toLowerCase() !== filterUser.toLowerCase()) return false;
      if (filterRole && item.role.toLowerCase() !== filterRole.toLowerCase()) return false;
      if (filterModule && item.module.toLowerCase() !== filterModule.toLowerCase()) return false;
      if (filterDateFrom && yyyyMmDd && yyyyMmDd < filterDateFrom) return false;
      if (filterDateTo && yyyyMmDd && yyyyMmDd > filterDateTo) return false;
      if (filterTimeFrom && hhMm && hhMm < filterTimeFrom) return false;
      if (filterTimeTo && hhMm && hhMm > filterTimeTo) return false;

      if (searchText.trim()) {
        const q = searchText.toLowerCase();
        const hay = `${item.user_email} ${item.role} ${item.module} ${item.action} ${item.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    logs,
    filterUser,
    filterRole,
    filterModule,
    filterDateFrom,
    filterDateTo,
    filterTimeFrom,
    filterTimeTo,
    searchText
  ]);

  const resetFilters = () => {
    setFilterUser('');
    setFilterRole('');
    setFilterModule('');
    setFilterDateFrom('');
    setFilterDateTo('');
    setFilterTimeFrom('');
    setFilterTimeTo('');
    setSearchText('');
  };

  return (
    <div className="bg-white rounded-lg shadow border border-gray-200 p-6 space-y-5">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center border-b border-gray-200 pb-4 gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-800 flex items-center space-x-2">
            <ShieldCheck className="w-5 h-5 text-blue-600" />
            <span>Auditoría Universal del Sistema</span>
          </h2>
          <p className="text-xs text-gray-500">
            Registro consolidado de acciones en almacén, CSV, producción, reportes y base de datos con filtros por persona, rol, fecha y hora.
          </p>
        </div>

        <button
          type="button"
          onClick={resetFilters}
          className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-semibold cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Limpiar Filtros</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 bg-red-100 text-red-700 rounded text-xs">{errorMsg}</div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-lg border border-slate-200 text-xs">
        <div>
          <label className="font-semibold text-gray-700 mb-1 flex items-center space-x-1">
            <User className="w-3.5 h-3.5 text-blue-600" />
            <span>Persona / Usuario</span>
          </label>
          <select
            value={filterUser}
            onChange={(e) => setFilterUser(e.target.value)}
            className="w-full border rounded p-2 bg-white"
          >
            <option value="">Todos los usuarios</option>
            {uniqueUsers.map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="font-semibold text-gray-700 mb-1 flex items-center space-x-1">
            <Layers className="w-3.5 h-3.5 text-blue-600" />
            <span>Rol</span>
          </label>
          <select
            value={filterRole}
            onChange={(e) => setFilterRole(e.target.value)}
            className="w-full border rounded p-2 bg-white"
          >
            <option value="">Todos los roles</option>
            {uniqueRoles.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-semibold text-gray-700 mb-1">Zona / Módulo</label>
          <select
            value={filterModule}
            onChange={(e) => setFilterModule(e.target.value)}
            className="w-full border rounded p-2 bg-white"
          >
            <option value="">Todas las zonas</option>
            {uniqueModules.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-semibold text-gray-700 mb-1">Buscar palabra clave</label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Lote, OP, CSV, reporte..."
              className="w-full border rounded pl-8 pr-2 py-1.5 bg-white"
            />
          </div>
        </div>

        <div>
          <label className="block font-semibold text-gray-700 mb-1">Fecha Desde</label>
          <input
            type="date"
            value={filterDateFrom}
            onChange={(e) => setFilterDateFrom(e.target.value)}
            className="w-full border rounded p-1.5 bg-white"
          />
        </div>

        <div>
          <label className="block font-semibold text-gray-700 mb-1">Fecha Hasta</label>
          <input
            type="date"
            value={filterDateTo}
            onChange={(e) => setFilterDateTo(e.target.value)}
            className="w-full border rounded p-1.5 bg-white"
          />
        </div>

        <div>
          <label className="font-semibold text-gray-700 mb-1 flex items-center space-x-1">
            <Clock className="w-3.5 h-3.5 text-blue-600" />
            <span>Hora Desde</span>
          </label>
          <input
            type="time"
            value={filterTimeFrom}
            onChange={(e) => setFilterTimeFrom(e.target.value)}
            className="w-full border rounded p-1.5 bg-white"
          />
        </div>

        <div>
          <label className="font-semibold text-gray-700 mb-1 flex items-center space-x-1">
            <Clock className="w-3.5 h-3.5 text-blue-600" />
            <span>Hora Hasta</span>
          </label>
          <input
            type="time"
            value={filterTimeTo}
            onChange={(e) => setFilterTimeTo(e.target.value)}
            className="w-full border rounded p-1.5 bg-white"
          />
        </div>
      </div>

      <div className="text-xs text-gray-600 font-semibold">
        Mostrando {filteredLogs.length} de {logs.length} eventos registrados.
      </div>

      {loading ? (
        <div className="py-8 text-center text-xs text-gray-500">Cargando registros de auditoría...</div>
      ) : (
        <div className="overflow-x-auto border border-gray-200 rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-800 text-white text-[10px] uppercase">
                <th className="py-2.5 px-3">Fecha y Hora</th>
                <th className="py-2.5 px-3">Usuario</th>
                <th className="py-2.5 px-3">Rol</th>
                <th className="py-2.5 px-3">Zona / Módulo</th>
                <th className="py-2.5 px-3">Acción</th>
                <th className="py-2.5 px-3">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-6 text-center text-gray-400">
                    No hay eventos con los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((row) => (
                  <tr key={row.id} className="hover:bg-gray-50">
                    <td className="py-2 px-3 font-mono text-[11px] text-gray-600 whitespace-nowrap">
                      {row.created_at ? new Date(row.created_at).toLocaleString() : '-'}
                    </td>
                    <td className="py-2 px-3 font-semibold text-gray-800">{row.user_email}</td>
                    <td className="py-2 px-3">
                      <span className="bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded text-[10px] font-bold">
                        {row.role}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-700">{row.module}</td>
                    <td className="py-2 px-3 font-bold text-emerald-700">{row.action}</td>
                    <td className="py-2 px-3 text-gray-700">{row.summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}