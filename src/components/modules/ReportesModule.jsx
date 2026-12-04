import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../config/supabase';
import { logSystemAudit } from '../../utils/auditLogger';
import { FileDown, Filter, CheckCircle, AlertCircle } from 'lucide-react';

const REPORT_TYPES = [
  { id: 'INVENTARIO_MP', label: 'Inventario y Materia Prima' },
  { id: 'PRODUCTOS_TERMINADOS', label: 'Productos Terminados' },
  { id: 'PROVEEDORES', label: 'Proveedores' },
  { id: 'RECETAS', label: 'Recetas y Formulaciones' },
  { id: 'PRODUCCION', label: 'Producción y Conciliación' },
  { id: 'AUDITORIA_ACCIONES', label: 'Acciones por Persona / Rol / Fecha' }
];

const sanitizeSlug = (str) =>
  (str || 'GENERAL')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function ReportesModule({ userId = null, userEmail = '', userRole = '' }) {
  const [reportType, setReportType] = useState('INVENTARIO_MP');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedUser, setSelectedUser] = useState('');
  const [selectedRole, setSelectedRole] = useState('');
  const [orientation, setOrientation] = useState('portrait');

  const [dataset, setDataset] = useState({
    rawMaterials: [],
    finishedProducts: [],
    suppliers: [],
    recipes: [],
    productions: [],
    movements: []
  });

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  useEffect(() => {
    async function loadSources() {
      try {
        setLoading(true);
        const [
          { data: rm },
          { data: fp },
          { data: sp },
          { data: rc },
          { data: pr },
          { data: mv }
        ] = await Promise.all([
          supabase.from('raw_materials').select('*').order('name', { ascending: true }),
          supabase.from('finished_products').select('*').order('name', { ascending: true }),
          supabase.from('suppliers').select('*').order('name', { ascending: true }),
          supabase.from('recipes').select('*').order('name', { ascending: true }),
          supabase.from('productions').select('*').order('production_date', { ascending: false }),
          supabase.from('inventory_movements').select('*').order('created_at', { ascending: false }).limit(250)
        ]);

        setDataset({
          rawMaterials: rm || [],
          finishedProducts: fp || [],
          suppliers: sp || [],
          recipes: rc || [],
          productions: pr || [],
          movements: mv || []
        });
      } catch (err) {
        console.error('Error cargando datos para reportes:', err?.message || err);
        setErrorMsg('No se pudieron cargar los datos para generar el reporte.');
      } finally {
        setLoading(false);
      }
    }
    loadSources();
  }, []);

  const userOptions = useMemo(() => {
    const emails = new Set();
    for (const m of dataset.movements) if (m.user_email) emails.add(m.user_email);
    for (const p of dataset.productions) {
      if (p.created_by) emails.add(p.created_by);
      if (p.confirmed_by) emails.add(p.confirmed_by);
    }
    if (userEmail) emails.add(userEmail);
    return Array.from(emails).sort();
  }, [dataset, userEmail]);

  const rowsToRender = useMemo(() => {
    const inDateRange = (isoOrDate) => {
      if (!isoOrDate) return true;
      const day = String(isoOrDate).slice(0, 10);
      if (dateFrom && day < dateFrom) return false;
      if (dateTo && day > dateTo) return false;
      return true;
    };

    if (reportType === 'INVENTARIO_MP') {
      return dataset.rawMaterials.map((r) => ({
        c1: r.name,
        c2: r.category || '-',
        c3: `${Number(r.stock || 0).toFixed(2)} ${r.unit || ''}`,
        c4: `${Number(r.min_stock || 0).toFixed(2)}`,
        c5: `Bs. ${Number(r.unit_price || 0).toFixed(2)}`,
        c6: r.expiry_date || 'N/A'
      }));
    }

    if (reportType === 'PRODUCTOS_TERMINADOS') {
      return dataset.finishedProducts.map((p) => ({
        c1: p.name,
        c2: p.description || '-',
        c3: `${Number(p.stock || 0).toFixed(2)} ${p.unit || ''}`,
        c4: `Bs. ${Number(p.price || 0).toFixed(2)}`,
        c5: p.expiry_date || 'N/A',
        c6: 'Disponible'
      }));
    }

    if (reportType === 'PROVEEDORES') {
      return dataset.suppliers.map((s) => ({
        c1: s.code || '-',
        c2: s.business_name || s.name,
        c3: s.provider_type || '-',
        c4: s.city || '-',
        c5: s.phone || '-',
        c6: s.senasag_status || '-'
      }));
    }

    if (reportType === 'RECETAS') {
      return dataset.recipes.map((rc) => ({
        c1: rc.code || '-',
        c2: rc.name,
        c3: rc.product_name || '-',
        c4: rc.flavor || '-',
        c5: `Base ${Number(rc.reference_quantity || 0)} ${rc.reference_unit || ''}`,
        c6: rc.is_active ? 'Activa' : 'Inactiva'
      }));
    }

    if (reportType === 'PRODUCCION') {
      return dataset.productions
        .filter((p) => inDateRange(p.production_date))
        .filter((p) => !selectedUser || p.created_by === selectedUser || p.confirmed_by === selectedUser)
        .map((p) => ({
          c1: p.production_code,
          c2: p.production_date,
          c3: p.product_name,
          c4: `${Number(p.planned_total_qty || 0).toFixed(2)} ${p.total_unit || ''}`,
          c5: `${Number(p.actual_total_qty || 0).toFixed(2)} ${p.total_unit || ''}`,
          c6: `${p.status} · Bs. ${Number(p.actual_total_cost || 0).toFixed(2)}`
        }));
    }

    return dataset.movements
      .filter((m) => inDateRange(m.created_at))
      .filter((m) => !selectedUser || m.user_email === selectedUser)
      .filter(() => !selectedRole || selectedRole === 'ALMACEN' || selectedRole === 'SUPERADMIN')
      .map((m) => ({
        c1: m.created_at ? new Date(m.created_at).toLocaleString() : '-',
        c2: m.user_email || 'sistema',
        c3: 'ALMACEN',
        c4: m.movement_type,
        c5: `Doc ${m.document_number || '-'} · Lote ${m.lot_number || '-'}`,
        c6: `${Number(m.quantity || 0).toFixed(2)} ${m.unit || ''} ${m.notes ? '— ' + m.notes : ''}`
      }));
  }, [reportType, dataset, dateFrom, dateTo, selectedUser, selectedRole]);

  const headersForReport = useMemo(() => {
    if (reportType === 'INVENTARIO_MP') {
      return ['Insumo / MP', 'Categoría', 'Stock Actual', 'Mínimo', 'Precio Ref.', 'Caducidad'];
    }
    if (reportType === 'PRODUCTOS_TERMINADOS') {
      return ['Producto', 'Descripción', 'Stock Actual', 'Precio Unit.', 'Caducidad', 'Estado'];
    }
    if (reportType === 'PROVEEDORES') {
      return ['Código', 'Razón Social', 'Tipo', 'Ciudad', 'Teléfono', 'SENASAG'];
    }
    if (reportType === 'RECETAS') {
      return ['Código', 'Receta', 'Producto', 'Sabor', 'Referencia', 'Estado'];
    }
    if (reportType === 'PRODUCCION') {
      return ['Orden', 'Fecha', 'Producto', 'Previsto', 'Real', 'Estado / Costo'];
    }
    return ['Fecha y Hora', 'Usuario', 'Rol', 'Acción', 'Documento / Lote', 'Detalle'];
  }, [reportType]);

  const buildReadableFileName = () => {
    const today = new Date().toISOString().slice(0, 10);
    const parts = ['APPACREAM', 'REPORTE', sanitizeSlug(reportType)];
    if (selectedUser) parts.push(`USR_${sanitizeSlug(selectedUser)}`);
    if (selectedRole) parts.push(`ROL_${sanitizeSlug(selectedRole)}`);
    if (dateFrom || dateTo) parts.push(`${dateFrom || 'INICIO'}_A_${dateTo || 'HOY'}`);
    parts.push(today);
    return `${parts.join('_')}.pdf`;
  };

  const handleDownloadCartaPdf = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    const fileName = buildReadableFileName();
    const reportLabel = REPORT_TYPES.find((r) => r.id === reportType)?.label || reportType;
    const generatedAt = new Date().toLocaleString();

    const rowsHtml = rowsToRender
      .map(
        (r) => `
          <tr>
            <td>${escapeHtml(r.c1)}</td>
            <td>${escapeHtml(r.c2)}</td>
            <td>${escapeHtml(r.c3)}</td>
            <td>${escapeHtml(r.c4)}</td>
            <td>${escapeHtml(r.c5)}</td>
            <td>${escapeHtml(r.c6)}</td>
          </tr>`
      )
      .join('');

    const htmlDoc = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(fileName)}</title>
  <style>
    @page { size: letter ${orientation}; margin: 15mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111827; font-size: 11px; margin: 0; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-end; }
    .brand { font-size: 11px; font-weight: bold; letter-spacing: 1px; color: #1d4ed8; text-transform: uppercase; }
    .title { font-size: 17px; font-weight: bold; color: #0f172a; margin: 2px 0 0 0; }
    .meta { font-size: 10px; color: #374151; text-align: right; line-height: 1.45; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    th { background: #0f172a; color: #ffffff; text-align: left; padding: 7px 8px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.4px; }
    td { border-bottom: 1px solid #e5e7eb; padding: 6px 8px; font-size: 10px; vertical-align: top; }
    tr:nth-child(even) td { background: #f8fafc; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">APPACREAM · Sistema Lácteo Integral</div>
      <h1 class="title">${escapeHtml(reportLabel)}</h1>
    </div>
    <div class="meta">
      <div><strong>Generado por:</strong> ${escapeHtml(userEmail || 'sistema')}</div>
      <div><strong>Fecha y hora:</strong> ${escapeHtml(generatedAt)}</div>
      <div><strong>Total de registros:</strong> ${rowsToRender.length}</div>
    </div>
  </div>
  <table>
    <thead>
      <tr>${headersForReport.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr>
    </thead>
    <tbody>
      ${rowsHtml || '<tr><td colspan="6">Sin registros para los filtros seleccionados.</td></tr>'}
    </tbody>
  </table>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      document.body.removeChild(iframe);
      setErrorMsg('No se pudo preparar la vista de impresión.');
      return;
    }

    doc.open();
    doc.write(htmlDoc);
    doc.close();

    setTimeout(() => {
      try {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) {
            iframe.parentNode.removeChild(iframe);
          }
        }, 1000);
      }
    }, 150);

    const logged = await logSystemAudit({
      userId: userId || null,
      userEmail: userEmail || 'sistema',
      role: userRole || 'USUARIO',
      module: 'REPORTES',
      action: 'GENERAR_PDF_CARTA',
      summary: `Emitió reporte "${reportLabel}" (${rowsToRender.length} registros)`,
      metadata: {
        reportType,
        fileName,
        dateFrom: dateFrom || null,
        dateTo: dateTo || null,
        selectedUser: selectedUser || null,
        selectedRole: selectedRole || null,
        rowsCount: rowsToRender.length
      }
    });

    setSuccessMsg(
      logged
        ? `Reporte "${fileName}" preparado para guardar en PDF y registrado en Auditoría.`
        : `Reporte "${fileName}" preparado para guardar en PDF.`
    );
  };

  return (
    <div className="bg-white rounded-lg shadow border border-gray-200 p-6 space-y-5">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center border-b border-gray-200 pb-4 gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-800">Reportes en PDF (Tamaño Carta)</h2>
          <p className="text-xs text-gray-500">
            Genera reportes filtrados por módulo, fechas, persona o rol listos para guardar en PDF tamaño carta.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadCartaPdf}
          className="inline-flex items-center space-x-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-semibold cursor-pointer shadow-sm"
        >
          <FileDown className="w-4 h-4" />
          <span>Generar / Descargar PDF (Carta)</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 bg-red-100 text-red-700 rounded text-xs flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3 bg-green-100 text-green-700 rounded text-xs flex items-center space-x-2">
          <CheckCircle className="w-4 h-4 flex-shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 bg-slate-50 p-4 rounded-lg border border-slate-200 text-xs">
        <div className="lg:col-span-2">
          <label className="font-semibold text-gray-700 mb-1 flex items-center space-x-1">
            <Filter className="w-3.5 h-3.5 text-blue-600" />
            <span>Tipo de Reporte</span>
          </label>
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value)}
            className="w-full border rounded p-2 bg-white font-semibold"
          >
            {REPORT_TYPES.map((rt) => (
              <option key={rt.id} value={rt.id}>{rt.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-semibold text-gray-700 mb-1">Fecha Desde</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full border rounded p-2 bg-white"
          />
        </div>

        <div>
          <label className="block font-semibold text-gray-700 mb-1">Fecha Hasta</label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full border rounded p-2 bg-white"
          />
        </div>

        <div>
          <label className="block font-semibold text-gray-700 mb-1">Persona / Usuario</label>
          <select
            value={selectedUser}
            onChange={(e) => setSelectedUser(e.target.value)}
            className="w-full border rounded p-2 bg-white"
          >
            <option value="">Todos</option>
            {userOptions.map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-semibold text-gray-700 mb-1">Rol / Orientación</label>
          <div className="flex space-x-1">
            <select
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value)}
              className="w-1/2 border rounded p-2 bg-white"
            >
              <option value="">Rol</option>
              <option value="SUPERADMIN">SUPERADMIN</option>
              <option value="ALMACEN">ALMACEN</option>
              <option value="PRODUCCION">PRODUCCION</option>
            </select>
            <select
              value={orientation}
              onChange={(e) => setOrientation(e.target.value)}
              className="w-1/2 border rounded p-2 bg-white"
            >
              <option value="portrait">Vertical</option>
              <option value="landscape">Horizontal</option>
            </select>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center text-xs bg-slate-50 border border-slate-200 rounded p-3 gap-2">
        <div>
          <span className="font-semibold text-gray-700">Archivo sugerido: </span>
          <span className="font-mono font-bold text-gray-900">{buildReadableFileName()}</span>
        </div>
        <div className="text-gray-700 font-semibold">
          Filas en vista previa: {rowsToRender.length}
        </div>
      </div>

      {loading ? (
        <div className="py-8 text-center text-xs text-gray-500">Preparando vista previa...</div>
      ) : (
        <div className="overflow-x-auto border border-gray-200 rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-800 text-white text-[10px] uppercase">
                {headersForReport.map((h) => (
                  <th key={h} className="py-2 px-3">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {rowsToRender.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-6 text-center text-gray-400">
                    No hay datos que coincidan con el filtro seleccionado.
                  </td>
                </tr>
              ) : (
                rowsToRender.map((r, idx) => (
                  <tr key={idx} className="hover:bg-gray-50">
                    <td className="py-2 px-3 font-semibold text-gray-800">{r.c1}</td>
                    <td className="py-2 px-3 text-gray-600">{r.c2}</td>
                    <td className="py-2 px-3 text-gray-700">{r.c3}</td>
                    <td className="py-2 px-3 text-gray-700">{r.c4}</td>
                    <td className="py-2 px-3 text-gray-700">{r.c5}</td>
                    <td className="py-2 px-3 text-gray-700">{r.c6}</td>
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