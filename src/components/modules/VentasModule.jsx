import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../config/supabase';
import { logSystemAudit } from '../../utils/auditLogger';
import {
  CheckCircle,
  AlertCircle,
  PlusCircle,
  Truck,
  Tag,
  RotateCcw,
  DollarSign,
  Users
} from 'lucide-react';

function getProductName(p) {
  return p?.name || p?.product_name || p?.title || 'Producto sin nombre';
}

function getProductUnit(p) {
  return p?.unit || p?.measurement_unit || 'und';
}

function getProductStock(p) {
  return Number(p?.stock ?? p?.current_stock ?? p?.quantity ?? 0);
}

function getProductBasePrice(p) {
  return Number(p?.price ?? p?.unit_price ?? p?.sale_price ?? 0);
}

export default function VentasModule({
  subTab = 'ventas_consignador',
  userId = null,
  userEmail = '',
  userRole = ''
}) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const [products, setProducts] = useState([]);
  const [prices, setPrices] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [stocks, setStocks] = useState([]);
  const [sales, setSales] = useState([]);

  const [selectedStockId, setSelectedStockId] = useState('');
  const [sellQty, setSellQty] = useState('');
  const [sellCustomer, setSellCustomer] = useState('');

  const [assignSellerId, setAssignSellerId] = useState('');
  const [assignProductId, setAssignProductId] = useState('');
  const [assignLot, setAssignLot] = useState('LOTE-GENERAL');
  const [assignQty, setAssignQty] = useState('');

  const [filterSeller, setFilterSeller] = useState('');
  const [filterPayStatus, setFilterPayStatus] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');

  const [directType, setDirectType] = useState('DIRECTA_MAYORISTA');
  const [directCustomer, setDirectCustomer] = useState('');
  const [directProductId, setDirectProductId] = useState('');
  const [directLot, setDirectLot] = useState('LOTE-GENERAL');
  const [directQty, setDirectQty] = useState('');

  const [priceDrafts, setPriceDrafts] = useState({});
  const [marginDrafts, setMarginDrafts] = useState({});

  const loadData = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);

      const [
        { data: prodData, error: prodErr },
        { data: priceData },
        { data: profData },
        { data: stockData },
        { data: salesData },
        { data: prodOrdersData }
      ] = await Promise.all([
        supabase.from('finished_products').select('*'),
        supabase.from('product_prices').select('*'),
        supabase.from('profiles').select('id, email, first_name, last_name, roles(name)'),
        supabase
          .from('consignment_stocks')
          .select('*, finished_products(*), profiles(id, first_name, last_name, email, roles(name))')
          .order('updated_at', { ascending: false }),
        supabase
          .from('sales_records')
          .select('*, finished_products(*), profiles:seller_id(id, first_name, last_name, email)')
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('productions')
          .select(
            'product_name, status, actual_total_qty, actual_unit_cost, actual_raw_material_cost, actual_packaging_cost'
          )
          .eq('status', 'CONFIRMADA')
      ]);

      if (prodErr) throw prodErr;

      const sortedProds = [...(prodData || [])].sort((a, b) =>
        getProductName(a).localeCompare(getProductName(b))
      );

      setProducts(sortedProds);
      setPrices(priceData || []);
      setProfiles(profData || []);
      setStocks(stockData || []);
      setSales(salesData || []);

      // Solo se consideran órdenes CONFIRMADAS con cantidad real producida
      const costByProductKey = new Map();
      for (const ord of prodOrdersData || []) {
        const key = String(ord.product_name || '').trim().toLowerCase();
        const actualQty = Number(ord.actual_total_qty || 0);
        const directUnitCost = Number(ord.actual_unit_cost || 0);
        const combinedActualCost =
          Number(ord.actual_raw_material_cost || 0) + Number(ord.actual_packaging_cost || 0);

        let unitCost = 0;
        if (directUnitCost > 0) {
          unitCost = directUnitCost;
        } else if (key && actualQty > 0 && combinedActualCost > 0) {
          unitCost = combinedActualCost / actualQty;
        }

        if (key && unitCost > 0) {
          const prev = costByProductKey.get(key) || { sum: 0, count: 0 };
          costByProductKey.set(key, {
            sum: prev.sum + unitCost,
            count: prev.count + 1
          });
        }
      }

      const drafts = {};
      const margins = {};
      for (const p of sortedProds) {
        const existing = (priceData || []).find((pr) => pr.finished_product_id === p.id);
        const pNameKey = getProductName(p).trim().toLowerCase();
        const costInfo = costByProductKey.get(pNameKey);
        const manualOrCatalogPrice = getProductBasePrice(p);

        const prodUnitCost =
          costInfo && costInfo.count > 0
            ? costInfo.sum / costInfo.count
            : manualOrCatalogPrice;

        drafts[p.id] = {
          unit_cost: prodUnitCost.toFixed(2),
          wholesale_price: existing
            ? String(existing.wholesale_price)
            : manualOrCatalogPrice.toFixed(2),
          retail_price: existing
            ? String(existing.retail_price)
            : manualOrCatalogPrice.toFixed(2),
          consignment_price: existing
            ? String(existing.consignment_price)
            : manualOrCatalogPrice.toFixed(2),
          suggested_public_price: existing
            ? String(existing.suggested_public_price)
            : manualOrCatalogPrice.toFixed(2)
        };

        margins[p.id] = {
          wholesale_pct: '',
          retail_pct: '',
          consignment_pct: '',
          suggested_pct: ''
        };
      }
      setPriceDrafts(drafts);
      setMarginDrafts(margins);
    } catch (err) {
      console.error('Error cargando ventas:', err?.message || err);
      setErrorMsg('No se pudieron cargar los datos del módulo de ventas.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [subTab]);

  const myStocks = useMemo(
    () => stocks.filter((s) => s.seller_id === userId),
    [stocks, userId]
  );

  const myConsignmentSales = useMemo(
    () => sales.filter((s) => s.sale_type === 'CONSIGNACION' && s.seller_id === userId),
    [sales, userId]
  );

  const selectedStockObj = useMemo(
    () => myStocks.find((s) => s.id === selectedStockId) || null,
    [myStocks, selectedStockId]
  );

  const handleConsignorSell = async (e) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!selectedStockObj) {
      setErrorMsg('Selecciona un producto de tu stock.');
      return;
    }

    const qty = Number(sellQty);
    const available = Number(selectedStockObj.available_qty || 0);
    if (!qty || qty <= 0) {
      setErrorMsg('Ingresa una cantidad válida mayor a 0.');
      return;
    }
    if (qty > available) {
      setErrorMsg(`Solo tienes ${available} unidades disponibles.`);
      return;
    }

    try {
      setSaving(true);
      const { error: updErr } = await supabase
        .from('consignment_stocks')
        .update({
          sold_qty: Number(selectedStockObj.sold_qty || 0) + qty,
          updated_at: new Date().toISOString()
        })
        .eq('id', selectedStockObj.id);
      if (updErr) throw updErr;

      const pName = getProductName(selectedStockObj.finished_products);
      const pUnit = getProductUnit(selectedStockObj.finished_products);

      const { error: insErr } = await supabase.from('sales_records').insert([
        {
          sale_type: 'CONSIGNACION',
          seller_id: userId,
          customer_name: sellCustomer.trim() || 'Cliente final',
          finished_product_id: selectedStockObj.finished_product_id,
          lot_number: selectedStockObj.lot_number,
          quantity: qty,
          unit_price: Number(selectedStockObj.unit_delivery_price || 0),
          payment_status: 'PENDIENTE',
          created_by: userId
        }
      ]);
      if (insErr) throw insErr;

      await logSystemAudit({
        userId,
        userEmail,
        role: userRole || 'CONSIGNADOR',
        module: 'VENTAS_CONSIGNADOR',
        action: 'REGISTRAR_VENTA',
        summary: `Vendió ${qty} ${pUnit} de ${pName} (Lote ${selectedStockObj.lot_number}). Disponible restante: ${available - qty}`
      });

      setSellQty('');
      setSellCustomer('');
      setSuccessMsg(`Venta registrada. Tu stock disponible bajó de ${available} a ${available - qty}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err?.message || 'No se pudo registrar la venta.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeliverToConsignor = async (e) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const prod = products.find((p) => p.id === assignProductId);
    const qty = Number(assignQty);
    const currentStock = getProductStock(prod);

    if (!assignSellerId || !prod || !qty || qty <= 0) {
      setErrorMsg('Selecciona consignador, producto y cantidad válida.');
      return;
    }
    if (qty > currentStock) {
      setErrorMsg(`Stock insuficiente en almacén. Disponible: ${currentStock} ${getProductUnit(prod)}.`);
      return;
    }

    try {
      setSaving(true);
      const priceRow = prices.find((pr) => pr.finished_product_id === prod.id);
      const deliveryPrice = Number(priceRow?.consignment_price ?? getProductBasePrice(prod));
      const suggestedPrice = Number(priceRow?.suggested_public_price ?? getProductBasePrice(prod));
      const lotKey = assignLot.trim() || 'SIN-LOTE';
      const pName = getProductName(prod);
      const pUnit = getProductUnit(prod);

      const { error: prodErr } = await supabase
        .from('finished_products')
        .update({ stock: currentStock - qty })
        .eq('id', prod.id);
      if (prodErr) throw prodErr;

      await supabase.from('finished_products_movements').insert([
        {
          finished_product_id: prod.id,
          movement_type: 'SALIDA',
          quantity: qty,
          unit: pUnit,
          lot_number: lotKey,
          destination: 'Consignación',
          status: 'EN_CONSIGNACION',
          user_email: userEmail
        }
      ]);

      const existing = stocks.find(
        (s) =>
          s.seller_id === assignSellerId &&
          s.finished_product_id === prod.id &&
          s.lot_number === lotKey
      );

      if (existing) {
        await supabase
          .from('consignment_stocks')
          .update({
            assigned_qty: Number(existing.assigned_qty || 0) + qty,
            unit_delivery_price: deliveryPrice,
            suggested_price: suggestedPrice,
            updated_at: new Date().toISOString()
          })
          .eq('id', existing.id);
      } else {
        await supabase.from('consignment_stocks').insert([
          {
            seller_id: assignSellerId,
            finished_product_id: prod.id,
            lot_number: lotKey,
            assigned_qty: qty,
            sold_qty: 0,
            returned_qty: 0,
            unit_delivery_price: deliveryPrice,
            suggested_price: suggestedPrice
          }
        ]);
      }

      const consignorObj = profiles.find((u) => u.id === assignSellerId);
      await logSystemAudit({
        userId,
        userEmail,
        role: userRole || 'ADMIN',
        module: 'VENTAS_CONTROL_CONSIGNACION',
        action: 'ENTREGAR_CONSIGNACION',
        summary: `Entregó ${qty} ${pUnit} de ${pName} (Lote ${lotKey}) a ${consignorObj?.email || 'consignador'}`
      });

      setAssignQty('');
      setSuccessMsg(`Se entregaron ${qty} ${pUnit} de ${pName} al consignador.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err?.message || 'Error al entregar mercadería.');
    } finally {
      setSaving(false);
    }
  };

  const handleReturnToWarehouse = async (stockRow) => {
    const available = Number(stockRow.available_qty || 0);
    if (available <= 0) return;

    const pName = getProductName(stockRow.finished_products);
    const raw = window.prompt(
      `Cantidad a devolver a almacén de "${pName}" (Lote ${stockRow.lot_number}, Máx: ${available}):`,
      String(available)
    );
    if (raw === null) return;
    const retQty = Number(raw);
    if (!retQty || retQty <= 0 || retQty > available) {
      setErrorMsg('Cantidad de devolución inválida.');
      return;
    }

    try {
      setSaving(true);
      await supabase
        .from('consignment_stocks')
        .update({
          returned_qty: Number(stockRow.returned_qty || 0) + retQty,
          updated_at: new Date().toISOString()
        })
        .eq('id', stockRow.id);

      const prod = products.find((p) => p.id === stockRow.finished_product_id);
      if (prod) {
        await supabase
          .from('finished_products')
          .update({ stock: getProductStock(prod) + retQty })
          .eq('id', prod.id);
      }

      await logSystemAudit({
        userId,
        userEmail,
        role: userRole || 'ADMIN',
        module: 'VENTAS_CONTROL_CONSIGNACION',
        action: 'DEVOLUCION_ALMACEN',
        summary: `Devolvió ${retQty} ${getProductUnit(prod)} de ${pName} a almacén`
      });

      setSuccessMsg(`Se devolvieron ${retQty} unidades a Productos Terminados.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err?.message || 'Error al devolver.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePaymentStatus = async (saleRow) => {
    const nextStatus = saleRow.payment_status === 'PAGADO' ? 'PENDIENTE' : 'PAGADO';
    try {
      setSaving(true);
      const { error } = await supabase
        .from('sales_records')
        .update({
          payment_status: nextStatus,
          paid_at: nextStatus === 'PAGADO' ? new Date().toISOString() : null
        })
        .eq('id', saleRow.id);
      if (error) throw error;

      await logSystemAudit({
        userId,
        userEmail,
        role: userRole || 'ADMIN',
        module: 'VENTAS_CONTROL_CONSIGNACION',
        action: 'CAMBIAR_ESTADO_PAGO',
        summary: `Marcó venta de Bs. ${Number(saleRow.total_amount || 0).toFixed(2)} (${getProductName(saleRow.finished_products)}) como ${nextStatus}`
      });

      setSuccessMsg(`Venta marcada como ${nextStatus}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err?.message || 'No se pudo actualizar el estado de pago.');
    } finally {
      setSaving(false);
    }
  };

  const handleDirectSale = async (e) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const prod = products.find((p) => p.id === directProductId);
    const qty = Number(directQty);
    const currentStock = getProductStock(prod);

    if (!prod || !qty || qty <= 0) {
      setErrorMsg('Selecciona producto y cantidad válida.');
      return;
    }
    if (qty > currentStock) {
      setErrorMsg(`Stock insuficiente. Disponible: ${currentStock}`);
      return;
    }

    try {
      setSaving(true);
      const priceRow = prices.find((pr) => pr.finished_product_id === prod.id);
      const unitPrice =
        directType === 'DIRECTA_MAYORISTA'
          ? Number(priceRow?.wholesale_price ?? getProductBasePrice(prod))
          : Number(priceRow?.retail_price ?? getProductBasePrice(prod));
      const lotKey = directLot.trim() || 'SIN-LOTE';
      const pName = getProductName(prod);
      const pUnit = getProductUnit(prod);

      const { error: prodErr } = await supabase
        .from('finished_products')
        .update({ stock: currentStock - qty })
        .eq('id', prod.id);
      if (prodErr) throw prodErr;

      await supabase.from('finished_products_movements').insert([
        {
          finished_product_id: prod.id,
          movement_type: 'SALIDA',
          quantity: qty,
          unit: pUnit,
          lot_number: lotKey,
          destination: `Venta Directa (${directCustomer.trim() || 'Cliente'})`,
          status: 'VENDIDO',
          user_email: userEmail
        }
      ]);

      await supabase.from('sales_records').insert([
        {
          sale_type: directType,
          seller_id: userId,
          customer_name: directCustomer.trim() || 'Cliente directo',
          finished_product_id: prod.id,
          lot_number: lotKey,
          quantity: qty,
          unit_price: unitPrice,
          payment_status: 'PAGADO',
          paid_at: new Date().toISOString(),
          created_by: userId
        }
      ]);

      await logSystemAudit({
        userId,
        userEmail,
        role: userRole || 'VENTAS',
        module: 'VENTAS_DIRECTAS',
        action: directType,
        summary: `Venta directa (${directType}) de ${qty} ${pUnit} de ${pName} a Bs. ${unitPrice.toFixed(2)} c/u`
      });

      setDirectQty('');
      setDirectCustomer('');
      setSuccessMsg(`Venta directa registrada por Bs. ${(qty * unitPrice).toFixed(2)}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err?.message || 'Error al registrar venta directa.');
    } finally {
      setSaving(false);
    }
  };

  const applyPercentToField = (productId, fieldKey, pctKey) => {
    const draft = priceDrafts[productId];
    const margins = marginDrafts[productId];
    if (!draft || !margins) return;

    const unitCost = Number(draft.unit_cost || 0);
    const pct = Number(margins[pctKey] || 0);
    if (unitCost <= 0) {
      setErrorMsg(
        'Este producto no tiene costo base registrado; ingresa el precio en Bs. directamente.'
      );
      return;
    }

    const calculated = unitCost * (1 + pct / 100);
    setPriceDrafts((prev) => ({
      ...prev,
      [productId]: {
        ...prev[productId],
        [fieldKey]: calculated.toFixed(2)
      }
    }));
  };

  const handleSavePrice = async (productId) => {
    const draft = priceDrafts[productId];
    if (!draft) return;

    try {
      setSaving(true);
      setErrorMsg(null);

      const payload = {
        finished_product_id: productId,
        wholesale_price: Number(draft.wholesale_price || 0),
        retail_price: Number(draft.retail_price || 0),
        consignment_price: Number(draft.consignment_price || 0),
        suggested_public_price: Number(draft.suggested_public_price || 0),
        updated_by: userId,
        updated_at: new Date().toISOString()
      };

      const { error } = await supabase
        .from('product_prices')
        .upsert([payload], { onConflict: 'finished_product_id' });
      if (error) throw error;

      const prod = products.find((p) => p.id === productId);
      await logSystemAudit({
        userId,
        userEmail,
        role: userRole || 'ADMIN',
        module: 'VENTAS_PRECIOS',
        action: 'ACTUALIZAR_PRECIOS',
        summary: `Actualizó precios de ${getProductName(prod)}: Mayorista Bs.${payload.wholesale_price}, Minorista Bs.${payload.retail_price}, Consignación Bs.${payload.consignment_price}, Sugerido Bs.${payload.suggested_public_price}`
      });

      setSuccessMsg(`Precios guardados para ${getProductName(prod)}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err?.message || 'No se pudieron guardar los precios.');
    } finally {
      setSaving(false);
    }
  };

  const consignorSummaries = useMemo(() => {
    const map = new Map();

    for (const s of stocks) {
      const sid = s.seller_id;
      if (!sid) continue;
      if (!map.has(sid)) {
        map.set(sid, {
          seller_id: sid,
          name:
            `${s.profiles?.first_name || ''} ${s.profiles?.last_name || ''}`.trim() ||
            s.profiles?.email ||
            sid,
          email: s.profiles?.email || '-',
          role: s.profiles?.roles?.name || 'CONSIGNADOR',
          assigned: 0,
          sold: 0,
          available: 0,
          toSettle: 0,
          paidAmount: 0,
          pendingAmount: 0
        });
      }
      const entry = map.get(sid);
      entry.assigned += Number(s.assigned_qty || 0);
      entry.sold += Number(s.sold_qty || 0);
      entry.available += Number(s.available_qty || 0);
      entry.toSettle += Number(s.sold_qty || 0) * Number(s.unit_delivery_price || 0);
    }

    for (const sl of sales) {
      if (sl.sale_type !== 'CONSIGNACION' || !sl.seller_id) continue;
      const entry = map.get(sl.seller_id);
      if (!entry) continue;
      const amt = Number(sl.total_amount || 0);
      if (sl.payment_status === 'PAGADO') {
        entry.paidAmount += amt;
      } else {
        entry.pendingAmount += amt;
      }
    }

    return Array.from(map.values()).filter(
      (c) => !filterSeller || c.seller_id === filterSeller
    );
  }, [stocks, sales, filterSeller]);

  const filteredControlSales = useMemo(() => {
    return sales
      .filter((s) => s.sale_type === 'CONSIGNACION')
      .filter((s) => !filterSeller || s.seller_id === filterSeller)
      .filter((s) => !filterPayStatus || (s.payment_status || 'PENDIENTE') === filterPayStatus)
      .filter((s) => {
        if (!s.created_at) return true;
        const day = String(s.created_at).slice(0, 10);
        if (filterDateFrom && day < filterDateFrom) return false;
        if (filterDateTo && day > filterDateTo) return false;
        return true;
      });
  }, [sales, filterSeller, filterPayStatus, filterDateFrom, filterDateTo]);

  const directSales = useMemo(
    () =>
      sales.filter(
        (s) => s.sale_type === 'DIRECTA_MAYORISTA' || s.sale_type === 'DIRECTA_MINORISTA'
      ),
    [sales]
  );

  return (
    <div className="bg-white rounded-lg shadow border border-gray-200 p-6 space-y-5">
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

      {loading ? (
        <div className="py-10 text-center text-xs text-gray-500">Cargando información...</div>
      ) : subTab === 'ventas_consignador' ? (
        <div className="space-y-6">
          <div className="border-b pb-3">
            <h2 className="text-lg font-bold text-gray-800">Mi Consignación y Ventas</h2>
            <p className="text-xs text-gray-500">
              Consulta el stock que tienes asignado y registra tus ventas para actualizar tu inventario.
            </p>
          </div>

          <form
            onSubmit={handleConsignorSell}
            className="bg-blue-50/70 border border-blue-200 rounded-lg p-4 space-y-3 text-xs"
          >
            <h3 className="font-bold text-blue-950 text-sm flex items-center space-x-1.5">
              <PlusCircle className="w-4 h-4 text-blue-600" />
              <span>Registrar Venta</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="lg:col-span-2">
                <label className="block font-semibold text-gray-700 mb-1">Mi Producto Disponible</label>
                <select
                  value={selectedStockId}
                  onChange={(e) => setSelectedStockId(e.target.value)}
                  required
                  className="w-full border rounded p-2 bg-white font-semibold"
                >
                  <option value="">-- Selecciona producto --</option>
                  {myStocks
                    .filter((s) => Number(s.available_qty || 0) > 0)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {getProductName(s.finished_products)} · Lote {s.lot_number} (Disp:{' '}
                        {s.available_qty} {getProductUnit(s.finished_products)})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Cantidad Vendida</label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  max={selectedStockObj ? Number(selectedStockObj.available_qty) : undefined}
                  value={sellQty}
                  onChange={(e) => setSellQty(e.target.value)}
                  placeholder="Ej. 2"
                  required
                  className="w-full border rounded p-2 bg-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Cliente (Opcional)</label>
                <div className="flex space-x-2">
                  <input
                    type="text"
                    value={sellCustomer}
                    onChange={(e) => setSellCustomer(e.target.value)}
                    placeholder="Ej. Cliente"
                    className="w-full border rounded p-2 bg-white"
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 rounded cursor-pointer whitespace-nowrap"
                  >
                    Vender
                  </button>
                </div>
              </div>
            </div>

            {selectedStockObj && (
              <div className="text-[11px] text-blue-900 bg-white/80 rounded p-2 border border-blue-100 flex flex-wrap gap-4">
                <span>
                  <strong>Precio de entrega:</strong> Bs.{' '}
                  {Number(selectedStockObj.unit_delivery_price || 0).toFixed(2)}
                </span>
                <span>
                  <strong>Precio sugerido al público:</strong> Bs.{' '}
                  {Number(selectedStockObj.suggested_price || 0).toFixed(2)}
                </span>
                <span>
                  <strong>Stock disponible:</strong> {selectedStockObj.available_qty}{' '}
                  {getProductUnit(selectedStockObj.finished_products)}
                </span>
              </div>
            )}
          </form>

          <div className="overflow-x-auto border border-gray-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-800 text-white text-[10px] uppercase">
                  <th className="py-2 px-3">Producto</th>
                  <th className="py-2 px-3">Lote</th>
                  <th className="py-2 px-3">Recibido</th>
                  <th className="py-2 px-3">Vendido</th>
                  <th className="py-2 px-3">Disponible</th>
                  <th className="py-2 px-3">Precio Entrega</th>
                  <th className="py-2 px-3">Sugerido Público</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {myStocks.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="py-6 text-center text-gray-400">
                      Aún no tienes productos asignados en consignación.
                    </td>
                  </tr>
                ) : (
                  myStocks.map((row) => (
                    <tr key={row.id} className="hover:bg-gray-50">
                      <td className="py-2 px-3 font-bold text-gray-800">
                        {getProductName(row.finished_products)}
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px]">{row.lot_number}</td>
                      <td className="py-2 px-3">{row.assigned_qty}</td>
                      <td className="py-2 px-3 text-emerald-700 font-bold">{row.sold_qty}</td>
                      <td className="py-2 px-3">
                        <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold">
                          {row.available_qty}
                        </span>
                      </td>
                      <td className="py-2 px-3">
                        Bs. {Number(row.unit_delivery_price || 0).toFixed(2)}
                      </td>
                      <td className="py-2 px-3 text-gray-500">
                        Bs. {Number(row.suggested_price || 0).toFixed(2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="overflow-x-auto border border-gray-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-800 text-white text-[10px] uppercase">
                  <th className="py-2 px-3">Fecha y Hora</th>
                  <th className="py-2 px-3">Cliente</th>
                  <th className="py-2 px-3">Producto</th>
                  <th className="py-2 px-3">Cantidad</th>
                  <th className="py-2 px-3">Total (Bs.)</th>
                  <th className="py-2 px-3">Estado de Pago</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {myConsignmentSales.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="py-6 text-center text-gray-400">
                      No has registrado ventas todavía.
                    </td>
                  </tr>
                ) : (
                  myConsignmentSales.map((s) => (
                    <tr key={s.id} className="hover:bg-gray-50">
                      <td className="py-2 px-3 font-mono text-[11px] text-gray-600">
                        {new Date(s.created_at).toLocaleString()}
                      </td>
                      <td className="py-2 px-3">{s.customer_name || '-'}</td>
                      <td className="py-2 px-3 font-semibold text-gray-800">
                        {getProductName(s.finished_products)} (Lote {s.lot_number})
                      </td>
                      <td className="py-2 px-3 font-bold">
                        {s.quantity} {getProductUnit(s.finished_products)}
                      </td>
                      <td className="py-2 px-3 font-bold text-slate-900">
                        Bs. {Number(s.total_amount || 0).toFixed(2)}
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            s.payment_status === 'PAGADO'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {s.payment_status || 'PENDIENTE'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : subTab === 'ventas_control_consignacion' ? (
        <div className="space-y-6">
          <div className="border-b pb-3">
            <h2 className="text-lg font-bold text-gray-800">
              Control de Consignaciones y Pagos
            </h2>
            <p className="text-xs text-gray-500">
              Entrega mercadería por lote desde almacén, revisa el stock y ventas de cada consignador y controla pagos.
            </p>
          </div>

          <form
            onSubmit={handleDeliverToConsignor}
            className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3 text-xs"
          >
            <h3 className="font-bold text-gray-800 text-sm flex items-center space-x-1.5">
              <Truck className="w-4 h-4 text-blue-600" />
              <span>Entregar Mercadería a Consignador</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Consignador</label>
                <select
                  value={assignSellerId}
                  onChange={(e) => setAssignSellerId(e.target.value)}
                  required
                  className="w-full border rounded p-2 bg-white"
                >
                  <option value="">-- Consignador --</option>
                  {profiles.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.first_name || ''} {u.last_name || ''} ({u.email})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Producto Terminado
                </label>
                <select
                  value={assignProductId}
                  onChange={(e) => setAssignProductId(e.target.value)}
                  required
                  className="w-full border rounded p-2 bg-white"
                >
                  <option value="">-- Producto --</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {getProductName(p)} (Almacén: {getProductStock(p)} {getProductUnit(p)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Lote</label>
                <input
                  type="text"
                  value={assignLot}
                  onChange={(e) => setAssignLot(e.target.value)}
                  className="w-full border rounded p-2 bg-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Cantidad</label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={assignQty}
                  onChange={(e) => setAssignQty(e.target.value)}
                  placeholder="Ej. 20"
                  required
                  className="w-full border rounded p-2 bg-white"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-3 rounded cursor-pointer"
                >
                  {saving ? 'Entregando...' : 'Entregar Stock'}
                </button>
              </div>
            </div>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 p-3 rounded border border-slate-200 text-xs">
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Consignador</label>
              <select
                value={filterSeller}
                onChange={(e) => setFilterSeller(e.target.value)}
                className="w-full border rounded p-1.5 bg-white"
              >
                <option value="">Todos</option>
                {profiles.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.first_name || u.email}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1">Estado de Pago</label>
              <select
                value={filterPayStatus}
                onChange={(e) => setFilterPayStatus(e.target.value)}
                className="w-full border rounded p-1.5 bg-white"
              >
                <option value="">Todos</option>
                <option value="PENDIENTE">PENDIENTE</option>
                <option value="PAGADO">PAGADO</option>
              </select>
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
          </div>

          <div>
            <h3 className="text-sm font-bold text-gray-800 mb-2 flex items-center space-x-1.5">
              <Users className="w-4 h-4 text-blue-600" />
              <span>Resumen por Consignador</span>
            </h3>
            <div className="overflow-x-auto border border-gray-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-800 text-white text-[10px] uppercase">
                    <th className="py-2 px-3">Consignador</th>
                    <th className="py-2 px-3">Contacto</th>
                    <th className="py-2 px-3">Entregado</th>
                    <th className="py-2 px-3">Vendido</th>
                    <th className="py-2 px-3">Disponible</th>
                    <th className="py-2 px-3">Pendiente Pago (Bs.)</th>
                    <th className="py-2 px-3">Pagado (Bs.)</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {consignorSummaries.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="py-6 text-center text-gray-400">
                        Sin consignadores con mercadería asignada.
                      </td>
                    </tr>
                  ) : (
                    consignorSummaries.map((c) => (
                      <tr key={c.seller_id} className="hover:bg-gray-50">
                        <td className="py-2 px-3 font-bold text-gray-800">{c.name}</td>
                        <td className="py-2 px-3 text-gray-600">{c.email}</td>
                        <td className="py-2 px-3">{c.assigned}</td>
                        <td className="py-2 px-3 text-emerald-700 font-bold">{c.sold}</td>
                        <td className="py-2 px-3 font-bold text-blue-700">{c.available}</td>
                        <td className="py-2 px-3 font-bold text-amber-700">
                          Bs. {c.pendingAmount.toFixed(2)}
                        </td>
                        <td className="py-2 px-3 font-bold text-emerald-700">
                          Bs. {c.paidAmount.toFixed(2)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="overflow-x-auto border border-gray-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-800 text-white text-[10px] uppercase">
                  <th className="py-2 px-3">Consignador</th>
                  <th className="py-2 px-3">Producto</th>
                  <th className="py-2 px-3">Lote</th>
                  <th className="py-2 px-3">Entregado</th>
                  <th className="py-2 px-3">Vendido</th>
                  <th className="py-2 px-3">Disponible</th>
                  <th className="py-2 px-3">Devolver a Almacén</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {stocks
                  .filter((s) => !filterSeller || s.seller_id === filterSeller)
                  .map((row) => (
                    <tr key={row.id} className="hover:bg-gray-50">
                      <td className="py-2 px-3 font-semibold text-gray-800">
                        {row.profiles?.first_name || row.profiles?.email}
                      </td>
                      <td className="py-2 px-3 font-bold">
                        {getProductName(row.finished_products)}
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px]">{row.lot_number}</td>
                      <td className="py-2 px-3">{row.assigned_qty}</td>
                      <td className="py-2 px-3 text-emerald-700 font-bold">{row.sold_qty}</td>
                      <td className="py-2 px-3 font-bold text-blue-700">{row.available_qty}</td>
                      <td className="py-2 px-3">
                        {Number(row.available_qty || 0) > 0 && (
                          <button
                            type="button"
                            onClick={() => handleReturnToWarehouse(row)}
                            className="inline-flex items-center space-x-1 text-[11px] text-amber-700 hover:underline cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Devolver</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          <div className="overflow-x-auto border border-gray-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-800 text-white text-[10px] uppercase">
                  <th className="py-2 px-3">Fecha y Hora</th>
                  <th className="py-2 px-3">Consignador</th>
                  <th className="py-2 px-3">Producto</th>
                  <th className="py-2 px-3">Cantidad</th>
                  <th className="py-2 px-3">Total (Bs.)</th>
                  <th className="py-2 px-3">Pago</th>
                  <th className="py-2 px-3">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredControlSales.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="py-6 text-center text-gray-400">
                      Sin ventas en consignación para los filtros seleccionados.
                    </td>
                  </tr>
                ) : (
                  filteredControlSales.map((s) => (
                    <tr key={s.id} className="hover:bg-gray-50">
                      <td className="py-2 px-3 font-mono text-[11px] text-gray-600">
                        {new Date(s.created_at).toLocaleString()}
                      </td>
                      <td className="py-2 px-3 font-semibold text-gray-800">
                        {s.profiles?.first_name || s.profiles?.email || '-'}
                      </td>
                      <td className="py-2 px-3">
                        {getProductName(s.finished_products)} (Lote {s.lot_number})
                      </td>
                      <td className="py-2 px-3 font-bold">
                        {s.quantity} {getProductUnit(s.finished_products)}
                      </td>
                      <td className="py-2 px-3 font-bold">
                        Bs. {Number(s.total_amount || 0).toFixed(2)}
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            s.payment_status === 'PAGADO'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {s.payment_status || 'PENDIENTE'}
                        </span>
                      </td>
                      <td className="py-2 px-3">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleTogglePaymentStatus(s)}
                          className="inline-flex items-center space-x-1 px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-[11px] cursor-pointer"
                        >
                          <DollarSign className="w-3 h-3" />
                          <span>
                            {s.payment_status === 'PAGADO' ? 'Marcar Pendiente' : 'Marcar Pagado'}
                          </span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : subTab === 'ventas_directas' ? (
        <div className="space-y-6">
          <div className="border-b pb-3">
            <h2 className="text-lg font-bold text-gray-800">Ventas Directas (Mayorista / Minorista)</h2>
            <p className="text-xs text-gray-500">
              Registra ventas directas a compradores mayoristas o minoristas descontando de almacén.
            </p>
          </div>

          <form
            onSubmit={handleDirectSale}
            className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3 text-xs"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Tipo de Venta</label>
                <select
                  value={directType}
                  onChange={(e) => setDirectType(e.target.value)}
                  className="w-full border rounded p-2 bg-white font-semibold"
                >
                  <option value="DIRECTA_MAYORISTA">Mayorista</option>
                  <option value="DIRECTA_MINORISTA">Minorista</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Producto Terminado</label>
                <select
                  value={directProductId}
                  onChange={(e) => setDirectProductId(e.target.value)}
                  required
                  className="w-full border rounded p-2 bg-white"
                >
                  <option value="">-- Selecciona producto --</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {getProductName(p)} (Stock: {getProductStock(p)} {getProductUnit(p)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Comprador</label>
                <input
                  type="text"
                  value={directCustomer}
                  onChange={(e) => setDirectCustomer(e.target.value)}
                  placeholder="Ej. Comprador / Tienda"
                  className="w-full border rounded p-2 bg-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Cantidad</label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={directQty}
                  onChange={(e) => setDirectQty(e.target.value)}
                  placeholder="Ej. 10"
                  required
                  className="w-full border rounded p-2 bg-white"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-3 rounded cursor-pointer"
                >
                  {saving ? 'Guardando...' : 'Registrar Venta'}
                </button>
              </div>
            </div>
          </form>

          <div className="overflow-x-auto border border-gray-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-800 text-white text-[10px] uppercase">
                  <th className="py-2 px-3">Fecha y Hora</th>
                  <th className="py-2 px-3">Tipo</th>
                  <th className="py-2 px-3">Comprador</th>
                  <th className="py-2 px-3">Producto</th>
                  <th className="py-2 px-3">Cantidad</th>
                  <th className="py-2 px-3">Precio Unit.</th>
                  <th className="py-2 px-3">Total (Bs.)</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {directSales.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="py-6 text-center text-gray-400">
                      Sin ventas directas registradas.
                    </td>
                  </tr>
                ) : (
                  directSales.map((s) => (
                    <tr key={s.id} className="hover:bg-gray-50">
                      <td className="py-2 px-3 font-mono text-[11px] text-gray-600">
                        {new Date(s.created_at).toLocaleString()}
                      </td>
                      <td className="py-2 px-3 font-bold text-blue-700">
                        {s.sale_type === 'DIRECTA_MAYORISTA' ? 'MAYORISTA' : 'MINORISTA'}
                      </td>
                      <td className="py-2 px-3">{s.customer_name || '-'}</td>
                      <td className="py-2 px-3 font-semibold text-gray-800">
                        {getProductName(s.finished_products)}
                      </td>
                      <td className="py-2 px-3 font-bold">
                        {s.quantity} {getProductUnit(s.finished_products)}
                      </td>
                      <td className="py-2 px-3">Bs. {Number(s.unit_price || 0).toFixed(2)}</td>
                      <td className="py-2 px-3 font-bold text-emerald-700">
                        Bs. {Number(s.total_amount || 0).toFixed(2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="border-b pb-3 flex items-center space-x-2">
            <Tag className="w-5 h-5 text-blue-600" />
            <div>
              <h2 className="text-lg font-bold text-gray-800">Lista de Precios</h2>
              <p className="text-xs text-gray-500">
                Ingresa precios directos en Bs. o calcula por <strong>% de utilidad</strong> respecto al costo base (producciones confirmadas o precio base de almacén).
              </p>
            </div>
          </div>

          <div className="overflow-x-auto border border-gray-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-800 text-white text-[10px] uppercase">
                  <th className="py-2 px-3">Producto</th>
                  <th className="py-2 px-3">Costo Base (Bs.)</th>
                  <th className="py-2 px-3">Mayorista (Bs. / % Util.)</th>
                  <th className="py-2 px-3">Minorista (Bs. / % Util.)</th>
                  <th className="py-2 px-3">Consignación (Bs. / % Util.)</th>
                  <th className="py-2 px-3">Sugerido Público (Bs.)</th>
                  <th className="py-2 px-3">Guardar</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {products.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="py-6 text-center text-gray-400">
                      No hay productos terminados registrados en la tabla finished_products.
                    </td>
                  </tr>
                ) : (
                  products.map((p) => {
                    const d = priceDrafts[p.id] || {};
                    const m = marginDrafts[p.id] || {};
                    return (
                      <tr key={p.id} className="hover:bg-gray-50 align-top">
                        <td className="py-2.5 px-3 font-bold text-gray-800">
                          {getProductName(p)} ({getProductUnit(p)})
                        </td>
                        <td className="py-2.5 px-3 font-mono text-gray-700">
                          Bs. {Number(d.unit_cost || 0).toFixed(2)}
                        </td>

                        <td className="py-2.5 px-3 space-y-1">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={d.wholesale_price ?? ''}
                            onChange={(e) =>
                              setPriceDrafts((prev) => ({
                                ...prev,
                                [p.id]: { ...prev[p.id], wholesale_price: e.target.value }
                              }))
                            }
                            className="w-24 border rounded p-1 bg-white"
                          />
                          <div className="flex items-center space-x-1">
                            <input
                              type="number"
                              step="0.1"
                              placeholder="% util."
                              value={m.wholesale_pct ?? ''}
                              onChange={(e) =>
                                setMarginDrafts((prev) => ({
                                  ...prev,
                                  [p.id]: { ...prev[p.id], wholesale_pct: e.target.value }
                                }))
                              }
                              className="w-16 border rounded p-1 bg-white text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                applyPercentToField(p.id, 'wholesale_price', 'wholesale_pct')
                              }
                              className="px-1.5 py-0.5 bg-slate-200 hover:bg-slate-300 rounded text-[10px] font-semibold cursor-pointer"
                            >
                              Calc
                            </button>
                          </div>
                        </td>

                        <td className="py-2.5 px-3 space-y-1">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={d.retail_price ?? ''}
                            onChange={(e) =>
                              setPriceDrafts((prev) => ({
                                ...prev,
                                [p.id]: { ...prev[p.id], retail_price: e.target.value }
                              }))
                            }
                            className="w-24 border rounded p-1 bg-white"
                          />
                          <div className="flex items-center space-x-1">
                            <input
                              type="number"
                              step="0.1"
                              placeholder="% util."
                              value={m.retail_pct ?? ''}
                              onChange={(e) =>
                                setMarginDrafts((prev) => ({
                                  ...prev,
                                  [p.id]: { ...prev[p.id], retail_pct: e.target.value }
                                }))
                              }
                              className="w-16 border rounded p-1 bg-white text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                applyPercentToField(p.id, 'retail_price', 'retail_pct')
                              }
                              className="px-1.5 py-0.5 bg-slate-200 hover:bg-slate-300 rounded text-[10px] font-semibold cursor-pointer"
                            >
                              Calc
                            </button>
                          </div>
                        </td>

                        <td className="py-2.5 px-3 space-y-1">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={d.consignment_price ?? ''}
                            onChange={(e) =>
                              setPriceDrafts((prev) => ({
                                ...prev,
                                [p.id]: { ...prev[p.id], consignment_price: e.target.value }
                              }))
                            }
                            className="w-24 border rounded p-1 bg-white"
                          />
                          <div className="flex items-center space-x-1">
                            <input
                              type="number"
                              step="0.1"
                              placeholder="% util."
                              value={m.consignment_pct ?? ''}
                              onChange={(e) =>
                                setMarginDrafts((prev) => ({
                                  ...prev,
                                  [p.id]: { ...prev[p.id], consignment_pct: e.target.value }
                                }))
                              }
                              className="w-16 border rounded p-1 bg-white text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                applyPercentToField(p.id, 'consignment_price', 'consignment_pct')
                              }
                              className="px-1.5 py-0.5 bg-slate-200 hover:bg-slate-300 rounded text-[10px] font-semibold cursor-pointer"
                            >
                              Calc
                            </button>
                          </div>
                        </td>

                        <td className="py-2.5 px-3 space-y-1">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={d.suggested_public_price ?? ''}
                            onChange={(e) =>
                              setPriceDrafts((prev) => ({
                                ...prev,
                                [p.id]: { ...prev[p.id], suggested_public_price: e.target.value }
                              }))
                            }
                            className="w-24 border rounded p-1 bg-white"
                          />
                          <div className="flex items-center space-x-1">
                            <input
                              type="number"
                              step="0.1"
                              placeholder="% util."
                              value={m.suggested_pct ?? ''}
                              onChange={(e) =>
                                setMarginDrafts((prev) => ({
                                  ...prev,
                                  [p.id]: { ...prev[p.id], suggested_pct: e.target.value }
                                }))
                              }
                              className="w-16 border rounded p-1 bg-white text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                applyPercentToField(p.id, 'suggested_public_price', 'suggested_pct')
                              }
                              className="px-1.5 py-0.5 bg-slate-200 hover:bg-slate-300 rounded text-[10px] font-semibold cursor-pointer"
                            >
                              Calc
                            </button>
                          </div>
                        </td>

                        <td className="py-2.5 px-3">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleSavePrice(p.id)}
                            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded font-semibold cursor-pointer"
                          >
                            Guardar
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}