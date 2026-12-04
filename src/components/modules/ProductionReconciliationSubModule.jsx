import React, { useEffect, useState } from 'react';
import { supabase } from '../../config/supabase';
import {
  Scale, CheckCircle, AlertCircle, RotateCcw, PlusCircle,
  ShoppingBag, History, Eye, Filter, Sparkles, Lock, Trash2
} from 'lucide-react';

export default function ProductionReconciliationSubModule({ userEmail = '' }) {
  const [productions, setProductions] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [finishedProducts, setFinishedProducts] = useState([]);
  const [selectedProd, setSelectedProd] = useState(null);

  const [presentations, setPresentations] = useState([]);
  const [conciliations, setConciliations] = useState([]);
  const [allocations, setAllocations] = useState([]);

  const [filterProduct, setFilterProduct] = useState('');
  const [filterFlavor, setFilterFlavor] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');

  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [purchaseTargetConc, setPurchaseTargetConc] = useState(null);
  const [purchaseForm, setPurchaseForm] = useState({
    supplier_id: '',
    quantity: '',
    unit_price: '',
    lot_code: '',
    expiry_date: '',
    notes: ''
  });

  const [includeInStats, setIncludeInStats] = useState(true);
  const [closingObservations, setClosingObservations] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const loadProductionsList = async (keepSelectedId = null) => {
    try {
      setLoading(true);
      setErrorMsg(null);

      const [{ data: prodData, error: prodErr }, { data: supData }, { data: fpData }, { data: recData }] =
        await Promise.all([
          supabase
            .from('productions')
            .select('*')
            .order('production_date', { ascending: false })
            .order('created_at', { ascending: false }),
          supabase.from('suppliers').select('id, name, business_name').order('name', { ascending: true }),
          supabase.from('finished_products').select('id, name, unit, price, stock').order('name', { ascending: true }),
          supabase.from('recipes').select('id, name, code, reference_unit')
        ]);

      if (prodErr) throw prodErr;

      const recipeMap = new Map((recData || []).map((r) => [r.id, r]));
      const list = (prodData || []).map((p) => ({
        ...p,
        recipes: p.recipe_id ? recipeMap.get(p.recipe_id) || null : null
      }));

      setProductions(list);
      setSuppliers(supData || []);
      setFinishedProducts(fpData || []);

      const target =
        (keepSelectedId && list.find((p) => p.id === keepSelectedId)) ||
        (selectedProd && list.find((p) => p.id === selectedProd.id)) ||
        list[0] ||
        null;

      if (target) {
        await loadProductionDetail(target);
      } else {
        setSelectedProd(null);
        setPresentations([]);
        setConciliations([]);
        setAllocations([]);
      }
    } catch (err) {
      console.error('Error cargando producciones:', err.message);
      setErrorMsg('No se pudo cargar el historial de producciones.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProductionsList();
  }, []);

  const loadProductionDetail = async (prod) => {
    if (!prod) return;
    setSelectedProd(prod);
    setIncludeInStats(prod.include_in_recipe_stats !== false);
    setClosingObservations(prod.observations || '');
    setErrorMsg(null);

    try {
      const [
        { data: pres, error: presErr },
        { data: concs, error: concErr },
        { data: allocs, error: allocErr },
        { data: rawMats, error: rawErr }
      ] = await Promise.all([
        supabase
          .from('production_presentations')
          .select('*')
          .eq('production_id', prod.id)
          .order('created_at', { ascending: true }),
        supabase
          .from('production_material_conciliations')
          .select('*')
          .eq('production_id', prod.id)
          .order('created_at', { ascending: true }),
        supabase
          .from('production_lot_allocations')
          .select('*')
          .eq('production_id', prod.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('raw_materials')
          .select('id, name, stock, unit, unit_price')
      ]);

      if (presErr) throw presErr;
      if (concErr) throw concErr;
      if (allocErr) throw allocErr;
      if (rawErr) throw rawErr;

      const matMap = new Map((rawMats || []).map((m) => [m.id, m]));

      let normalizedConcs = (concs || []).map((c) => {
        const mat = matMap.get(c.raw_material_id) || null;
        const withdrawn = parseFloat(c.withdrawn_qty || 0);
        const actualConsumed =
          c.actual_consumed_qty !== null && c.actual_consumed_qty !== undefined
            ? parseFloat(c.actual_consumed_qty)
            : withdrawn;
        const diff = actualConsumed - withdrawn;

        return {
          ...c,
          raw_materials: mat,
          withdrawn_qty: withdrawn,
          actual_consumed_qty: actualConsumed,
          returned_qty: diff < 0 ? Math.abs(diff) : parseFloat(c.returned_qty || 0),
          extra_consumed_qty: diff > 0 ? diff : parseFloat(c.extra_consumed_qty || 0),
          purchased_during_qty: parseFloat(c.purchased_during_qty || 0),
          waste_or_loss_qty: parseFloat(c.waste_or_loss_qty || 0),
          observation: c.observation || ''
        };
      });

      // Si la orden está PLANIFICADA y aún no tiene conciliaciones guardadas, construir vista desde la receta
      if (normalizedConcs.length === 0 && prod.recipe_id) {
        const { data: recItems } = await supabase
          .from('recipe_items')
          .select('*')
          .eq('recipe_id', prod.recipe_id);

        const baseQty = parseFloat(prod.planned_total_qty || 0);
        normalizedConcs = (recItems || []).map((ri, idx) => {
          const mat = matMap.get(ri.raw_material_id) || null;
          const factor = parseFloat(ri.quantity_per_unit || ri.quantity || 0);
          const calcQty = factor * baseQty;
          return {
            id: ri.id || `temp-${idx}`,
            production_id: prod.id,
            raw_material_id: ri.raw_material_id,
            raw_materials: mat,
            item_role: ri.item_role || 'MATERIA_PRIMA',
            unit: ri.unit || mat?.unit || 'und',
            calculated_qty: calcQty,
            withdrawn_qty: 0,
            actual_consumed_qty: 0,
            returned_qty: 0,
            extra_consumed_qty: 0,
            purchased_during_qty: 0,
            waste_or_loss_qty: 0,
            estimated_unit_price: parseFloat(mat?.unit_price || 0),
            observation: ''
          };
        });
      }

      const normalizedAllocs = (allocs || []).map((a) => ({
        ...a,
        raw_materials: matMap.get(a.raw_material_id) || null
      }));

      setPresentations(pres || []);
      setConciliations(normalizedConcs);
      setAllocations(normalizedAllocs);
    } catch (err) {
      console.error('Error cargando detalle de producción:', err.message);
      setErrorMsg('No se pudo cargar el detalle de la orden.');
    }
  };

  const handleDeleteOrRevertProduction = async (prod) => {
    if (!prod) return;
    if (prod.status === 'CONFIRMADA' || prod.inventory_closed) {
      setErrorMsg('No se puede borrar una orden ya confirmada y cerrada. Realiza ajustes auditados en Almacén.');
      return;
    }

    const ok = window.confirm(
      `¿Borrar y revertir por completo la orden ${prod.production_code}? Si retiró insumos, se devolverán al inventario y se eliminará el registro.`
    );
    if (!ok) return;

    try {
      setSaving(true);
      setErrorMsg(null);
      setSuccessMsg(null);

      const { data: prodAllocs } = await supabase
        .from('production_lot_allocations')
        .select('*')
        .eq('production_id', prod.id)
        .eq('allocation_type', 'RETIRO_INICIAL');

      for (const al of prodAllocs || []) {
        const qty = parseFloat(al.quantity || 0);
        if (qty > 0 && al.lot_id) {
          const { data: lotRow } = await supabase
            .from('raw_material_lots')
            .select('quantity')
            .eq('id', al.lot_id)
            .single();
          if (lotRow) {
            await supabase
              .from('raw_material_lots')
              .update({ quantity: parseFloat(lotRow.quantity || 0) + qty })
              .eq('id', al.lot_id);
          }
        }
        if (qty > 0 && al.raw_material_id) {
          const { data: matRow } = await supabase
            .from('raw_materials')
            .select('stock')
            .eq('id', al.raw_material_id)
            .single();
          if (matRow) {
            await supabase
              .from('raw_materials')
              .update({ stock: parseFloat(matRow.stock || 0) + qty })
              .eq('id', al.raw_material_id);
          }
        }
      }

      await supabase
        .from('inventory_movements')
        .delete()
        .eq('document_number', prod.production_code);

      const { error: delErr } = await supabase
        .from('productions')
        .delete()
        .eq('id', prod.id);
      if (delErr) throw delErr;

      setSuccessMsg(`Orden ${prod.production_code} eliminada e inventario restaurado.`);
      if (selectedProd?.id === prod.id) setSelectedProd(null);
      await loadProductionsList();
    } catch (err) {
      console.error('Error revirtiendo producción:', err.message);
      setErrorMsg(err.message || 'No se pudo revertir la orden.');
    } finally {
      setSaving(false);
    }
  };

  const handleConsumedChange = (concId, newActualConsumedStr) => {
    const newActual = Math.max(0, parseFloat(newActualConsumedStr || 0));
    setConciliations((prev) =>
      prev.map((c) => {
        if (c.id !== concId) return c;
        const withdrawn = parseFloat(c.withdrawn_qty || 0);
        const purchased = parseFloat(c.purchased_during_qty || 0);
        const totalAvailableForRun = withdrawn + purchased;
        const diff = newActual - totalAvailableForRun;

        return {
          ...c,
          actual_consumed_qty: newActual,
          returned_qty: diff < 0 ? Math.abs(diff) : 0,
          extra_consumed_qty: diff > 0 ? diff : 0
        };
      })
    );
  };

  const handleConcFieldChange = (concId, field, value) => {
    setConciliations((prev) =>
      prev.map((c) => (c.id === concId ? { ...c, [field]: value } : c))
    );
  };

  const handlePresentationActualChange = (presId, field, value) => {
    setPresentations((prev) =>
      prev.map((p) => (p.id === presId ? { ...p, [field]: value } : p))
    );
  };

  const openPurchaseModal = (conc) => {
    setPurchaseTargetConc(conc);
    setPurchaseForm({
      supplier_id: suppliers[0]?.id || '',
      quantity: '',
      unit_price: conc.estimated_unit_price || conc.raw_materials?.unit_price || '',
      lot_code: `LCOMP-${Math.floor(100 + Math.random() * 900)}`,
      expiry_date: '',
      notes: `Compra en proceso de producción ${selectedProd?.production_code || ''}`
    });
    setShowPurchaseModal(true);
  };

  const handleRegisterPurchaseDuringProduction = async (e) => {
    e.preventDefault();
    if (!selectedProd || !purchaseTargetConc) return;

    const qty = parseFloat(purchaseForm.quantity || 0);
    const price = parseFloat(purchaseForm.unit_price || 0);
    if (qty <= 0) {
      setErrorMsg('Ingresa una cantidad comprada mayor a 0.');
      return;
    }

    try {
      setSaving(true);
      setErrorMsg(null);
      const actor = userEmail || 'sistema';
      const rawId = purchaseTargetConc.raw_material_id;
      const unit = purchaseTargetConc.unit;
      const lotCode = purchaseForm.lot_code || `LCOMP-${Date.now().toString().slice(-4)}`;

      const { data: newLot, error: lotErr } = await supabase
        .from('raw_material_lots')
        .insert([{
          raw_material_id: rawId,
          lot_code: lotCode,
          quantity: qty,
          unit_price: price,
          purchase_date: new Date().toISOString().split('T')[0],
          expiry_date: purchaseForm.expiry_date || null
        }])
        .select()
        .single();
      if (lotErr) throw lotErr;

      const { error: inMovErr } = await supabase.from('inventory_movements').insert([{
        movement_type: 'INGRESO',
        document_number: `COMP-${selectedProd.production_code}`,
        raw_material_id: rawId,
        lot_number: lotCode,
        quantity: qty,
        unit,
        unit_price: price,
        total_price: qty * price,
        notes: purchaseForm.notes || `Compra durante producción ${selectedProd.production_code}`,
        user_email: actor
      }]);
      if (inMovErr) throw inMovErr;

      const currentStock = parseFloat(purchaseTargetConc.raw_materials?.stock || 0);
      const updPayload = { stock: currentStock, updated_at: new Date().toISOString() };
      if (price > 0) updPayload.unit_price = price;

      const { error: matErr } = await supabase
        .from('raw_materials')
        .update(updPayload)
        .eq('id', rawId);
      if (matErr) throw matErr;

      if (newLot) {
        await supabase.from('raw_material_lots').update({ quantity: 0 }).eq('id', newLot.id);
      }

      await supabase.from('production_lot_allocations').insert([{
        production_id: selectedProd.id,
        conciliation_id: String(purchaseTargetConc.id).startsWith('temp-') ? null : purchaseTargetConc.id,
        raw_material_id: rawId,
        lot_id: newLot?.id || null,
        lot_code: lotCode,
        allocation_type: 'COMPRA_PRODUCCION',
        quantity: qty,
        unit_price: price,
        supplier_id: purchaseForm.supplier_id || null,
        expiry_date: purchaseForm.expiry_date || null,
        notes: purchaseForm.notes || 'Compra durante producción'
      }]);

      const updatedPurchased = parseFloat(purchaseTargetConc.purchased_during_qty || 0) + qty;
      const updatedConsumed = parseFloat(purchaseTargetConc.actual_consumed_qty || 0) + qty;
      const newObs = purchaseTargetConc.observation
        ? `${purchaseTargetConc.observation} | Compra ${qty} ${unit} (Lote ${lotCode})`
        : `Compra ${qty} ${unit} durante producción (Lote ${lotCode})`;

      setConciliations((prev) =>
        prev.map((c) =>
          c.id === purchaseTargetConc.id
            ? {
                ...c,
                purchased_during_qty: updatedPurchased,
                actual_consumed_qty: updatedConsumed,
                estimated_unit_price: price > 0 ? price : c.estimated_unit_price,
                observation: newObs
              }
            : c
        )
      );

      setShowPurchaseModal(false);
      setSuccessMsg(`Compra de ${qty} ${unit} (Lote ${lotCode}) registrada y aplicada a la producción.`);
    } catch (err) {
      console.error('Error registrando compra durante producción:', err.message);
      setErrorMsg(err.message || 'No se pudo registrar la compra en proceso.');
    } finally {
      setSaving(false);
    }
  };

  const actualProducedTotalQty = presentations.reduce((sum, p) => {
    return sum + parseFloat(p.actual_units || 0) * parseFloat(p.unit_volume || 1);
  }, 0);

  const plannedTotal = parseFloat(selectedProd?.planned_total_qty || 0);
  const actualYieldPct = plannedTotal > 0 ? (actualProducedTotalQty / plannedTotal) * 100 : 0;

  let actualRawCost = 0;
  let actualPkgCost = 0;

  conciliations.forEach((c) => {
    const consumed = parseFloat(c.actual_consumed_qty || 0);
    const price = parseFloat(c.estimated_unit_price || 0);
    const lineCost = consumed * price;
    if (c.item_role === 'EMPAQUE') actualPkgCost += lineCost;
    else actualRawCost += lineCost;
  });

  const actualTotalCost = actualRawCost + actualPkgCost;
  const actualUnitCost = actualProducedTotalQty > 0 ? actualTotalCost / actualProducedTotalQty : 0;

  const handleSaveOrConfirm = async (confirmClose = false) => {
    if (!selectedProd) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (selectedProd.status === 'CONFIRMADA' && confirmClose) {
      setErrorMsg('Esta producción ya fue confirmada y cerrada anteriormente.');
      return;
    }

    if (confirmClose) {
      const missingObs = conciliations.find((c) => {
        const diff = Math.abs(
          parseFloat(c.actual_consumed_qty || 0) -
            (parseFloat(c.withdrawn_qty || 0) + parseFloat(c.purchased_during_qty || 0))
        );
        return diff > 0.0001 && (!c.observation || c.observation.trim() === '');
      });
      if (missingObs) {
        setErrorMsg(
          `Indica una observación en "${missingObs.raw_materials?.name || 'insumo'}" para explicar la diferencia entre lo retirado y lo realmente utilizado.`
        );
        return;
      }
    }

    try {
      setSaving(true);
      const actor = userEmail || 'sistema';
      const shouldApplyInventoryConciliation = confirmClose && !selectedProd.inventory_closed;

      for (const c of conciliations) {
        const withdrawn = parseFloat(c.withdrawn_qty || 0);
        const purchased = parseFloat(c.purchased_during_qty || 0);
        const actualConsumed = parseFloat(c.actual_consumed_qty || 0);
        const totalAvailable = withdrawn + purchased;
        const diff = actualConsumed - totalAvailable;

        const returnedQty = diff < 0 ? Math.abs(diff) : parseFloat(c.returned_qty || 0);
        const extraQty = diff > 0 ? diff : parseFloat(c.extra_consumed_qty || 0);
        const wasteQty = parseFloat(c.waste_or_loss_qty || 0);
        const unitPrice = parseFloat(c.estimated_unit_price || 0);
        const lineActualCost = actualConsumed * unitPrice;

        if (!String(c.id).startsWith('temp-')) {
          await supabase
            .from('production_material_conciliations')
            .update({
              actual_consumed_qty: actualConsumed,
              returned_qty: returnedQty,
              extra_consumed_qty: extraQty,
              purchased_during_qty: purchased,
              waste_or_loss_qty: wasteQty,
              actual_total_cost: lineActualCost,
              observation: c.observation || null
            })
            .eq('id', c.id);
        }

        if (shouldApplyInventoryConciliation) {
          const rawId = c.raw_material_id;
          const unit = c.unit;

          if (returnedQty > 0.0001) {
            const { data: prevAllocs } = await supabase
              .from('production_lot_allocations')
              .select('*')
              .eq('production_id', selectedProd.id)
              .eq('raw_material_id', rawId)
              .eq('allocation_type', 'RETIRO_INICIAL')
              .order('created_at', { ascending: false });

            const targetAlloc = prevAllocs && prevAllocs[0];
            if (targetAlloc?.lot_id) {
              const { data: lotRow } = await supabase
                .from('raw_material_lots')
                .select('quantity')
                .eq('id', targetAlloc.lot_id)
                .single();
              if (lotRow) {
                await supabase
                  .from('raw_material_lots')
                  .update({ quantity: parseFloat(lotRow.quantity || 0) + returnedQty })
                  .eq('id', targetAlloc.lot_id);
              }
            }

            const { data: matRow } = await supabase
              .from('raw_materials')
              .select('stock')
              .eq('id', rawId)
              .single();
            await supabase
              .from('raw_materials')
              .update({ stock: parseFloat(matRow?.stock || 0) + returnedQty })
              .eq('id', rawId);

            await supabase.from('inventory_movements').insert([{
              movement_type: 'INGRESO',
              document_number: `DEV-${selectedProd.production_code}`,
              raw_material_id: rawId,
              lot_number: targetAlloc?.lot_code || 'DEV-LOTE',
              quantity: returnedQty,
              unit,
              unit_price: unitPrice,
              total_price: returnedQty * unitPrice,
              notes: `Devolución de sobrante de producción ${selectedProd.production_code}. ${c.observation || ''}`,
              user_email: actor
            }]);

            await supabase.from('production_lot_allocations').insert([{
              production_id: selectedProd.id,
              conciliation_id: String(c.id).startsWith('temp-') ? null : c.id,
              raw_material_id: rawId,
              lot_id: targetAlloc?.lot_id || null,
              lot_code: targetAlloc?.lot_code || 'DEV-LOTE',
              allocation_type: 'DEVOLUCION_SOBRANTE',
              quantity: returnedQty,
              unit_price: unitPrice,
              notes: c.observation || 'Devolución de sobrante'
            }]);
          }

          if (extraQty > 0.0001) {
            const { data: lots } = await supabase
              .from('raw_material_lots')
              .select('*')
              .eq('raw_material_id', rawId)
              .gt('quantity', 0)
              .order('expiry_date', { ascending: true, nullsFirst: false })
              .order('created_at', { ascending: true });

            let rem = extraQty;
            let usedLotCode = 'EXTRA-FEFO';

            for (const lot of lots || []) {
              if (rem <= 0) break;
              const take = Math.min(parseFloat(lot.quantity || 0), rem);
              if (take > 0) {
                if (usedLotCode === 'EXTRA-FEFO') usedLotCode = lot.lot_code;
                rem -= take;
                await supabase
                  .from('raw_material_lots')
                  .update({ quantity: Math.max(0, parseFloat(lot.quantity || 0) - take) })
                  .eq('id', lot.id);

                await supabase.from('production_lot_allocations').insert([{
                  production_id: selectedProd.id,
                  conciliation_id: String(c.id).startsWith('temp-') ? null : c.id,
                  raw_material_id: rawId,
                  lot_id: lot.id,
                  lot_code: lot.lot_code,
                  allocation_type: 'CONSUMO_ADICIONAL',
                  quantity: take,
                  unit_price: parseFloat(lot.unit_price || unitPrice),
                  expiry_date: lot.expiry_date || null,
                  notes: c.observation || 'Consumo adicional en producción'
                }]);
              }
            }

            const { data: matRow } = await supabase
              .from('raw_materials')
              .select('stock')
              .eq('id', rawId)
              .single();
            await supabase
              .from('raw_materials')
              .update({ stock: Math.max(0, parseFloat(matRow?.stock || 0) - extraQty) })
              .eq('id', rawId);

            await supabase.from('inventory_movements').insert([{
              movement_type: 'EGRESO',
              document_number: `EXT-${selectedProd.production_code}`,
              raw_material_id: rawId,
              lot_number: usedLotCode,
              quantity: extraQty,
              unit,
              unit_price: unitPrice,
              total_price: extraQty * unitPrice,
              notes: `Consumo adicional en producción ${selectedProd.production_code}. ${c.observation || ''}`,
              user_email: actor
            }]);
          }
        }
      }

      const totalProducedUnits = presentations.reduce((s, p) => s + parseFloat(p.actual_units || 0), 0);

      for (const pres of presentations) {
        const actUnits = parseFloat(pres.actual_units || 0);
        const shareRatio = totalProducedUnits > 0 ? actUnits / totalProducedUnits : 0;
        const presAllocatedCost = actualTotalCost * shareRatio;
        const presUnitCost = actUnits > 0 ? presAllocatedCost / actUnits : 0;

        await supabase
          .from('production_presentations')
          .update({
            actual_units: actUnits,
            expiry_date: pres.expiry_date || null,
            allocated_cost: presAllocatedCost,
            unit_cost: presUnitCost
          })
          .eq('id', pres.id);

        if (shouldApplyInventoryConciliation && actUnits > 0 && pres.finished_product_id) {
          const fp = finishedProducts.find((f) => f.id === pres.finished_product_id);
          const lotCode = pres.lot_code || `${selectedProd.production_code}-${(pres.flavor || 'PROD').slice(0, 3).toUpperCase()}`;

          await supabase.from('finished_product_lots').insert([{
            finished_product_id: pres.finished_product_id,
            lot_code: lotCode,
            quantity: actUnits,
            unit_price: presUnitCost > 0 ? presUnitCost : parseFloat(fp?.price || 0),
            production_date: selectedProd.production_date,
            expiry_date: pres.expiry_date || null,
            status: 'Disponible'
          }]);

          const nextFpStock = parseFloat(fp?.stock || 0) + actUnits;
          await supabase
            .from('finished_products')
            .update({ stock: nextFpStock })
            .eq('id', pres.finished_product_id);

          await supabase.from('finished_products_movements').insert([{
            movement_type: 'INGRESO_PRODUCCION',
            finished_product_id: pres.finished_product_id,
            lot_number: lotCode,
            quantity: actUnits,
            unit: fp?.unit || 'unidades',
            unit_price: presUnitCost,
            total_price: presAllocatedCost,
            destination: 'Almacén Productos Terminados',
            status: 'Disponible',
            notes: `Ingreso por cierre de orden ${selectedProd.production_code} (${pres.flavor} · ${pres.presentation_label})`,
            user_email: actor
          }]);
        }
      }

      const nextStatus = confirmClose ? 'CONFIRMADA' : 'EN_CONCILIACION';
      const { error: updProdErr } = await supabase
        .from('productions')
        .update({
          actual_total_qty: actualProducedTotalQty,
          actual_yield_pct: actualYieldPct,
          actual_raw_material_cost: actualRawCost,
          actual_packaging_cost: actualPkgCost,
          actual_total_cost: actualTotalCost,
          actual_unit_cost: actualUnitCost,
          status: nextStatus,
          include_in_recipe_stats: includeInStats,
          inventory_closed: confirmClose ? true : selectedProd.inventory_closed,
          observations: closingObservations || null,
          confirmed_by: confirmClose ? actor : selectedProd.confirmed_by,
          confirmed_at: confirmClose ? new Date().toISOString() : selectedProd.confirmed_at
        })
        .eq('id', selectedProd.id);

      if (updProdErr) throw updProdErr;

      setSuccessMsg(
        confirmClose
          ? `Producción ${selectedProd.production_code} CONFIRMADA y cerrada. Inventarios conciliados sin duplicados.`
          : `Conciliación y preferencia estadística guardadas para ${selectedProd.production_code}.`
      );

      await loadProductionsList(selectedProd.id);
    } catch (err) {
      console.error('Error guardando/confirmando producción:', err.message);
      setErrorMsg(err.message || 'No se pudo completar la conciliación.');
    } finally {
      setSaving(false);
    }
  };

  const filteredProductions = productions.filter((p) => {
    if (filterProduct && !p.product_name.toLowerCase().includes(filterProduct.toLowerCase())) {
      return false;
    }
    if (filterDateFrom && p.production_date < filterDateFrom) {
      return false;
    }
    if (filterDateTo && p.production_date > filterDateTo) {
      return false;
    }
    if (filterFlavor && selectedProd && p.id === selectedProd.id) {
      const matchFlavor = presentations.some((pr) =>
        (pr.flavor || '').toLowerCase().includes(filterFlavor.toLowerCase())
      );
      if (!matchFlavor) return false;
    }
    return true;
  });

  if (loading) {
    return (
      <div className="flex items-center space-x-2 py-8 text-xs text-gray-500">
        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
        <span>Cargando conciliación e historial de producciones...</span>
      </div>
    );
  }

  const isConfirmed = selectedProd?.status === 'CONFIRMADA';

  return (
    <div className="space-y-6">
      <div className="border-b border-gray-200 pb-4">
        <h3 className="text-base font-bold text-gray-800 flex items-center space-x-2">
          <Scale className="w-4 h-4 text-blue-600" />
          <span>Conciliación Real, Cierre Auditado, Rendimiento y Costos</span>
        </h3>
        <p className="text-xs text-gray-500">
          Compara previsto vs. real, devuelve sobrantes, registra consumos adicionales o compras en proceso, calcula costos históricos y cierra la orden.
        </p>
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

      <div className="border border-gray-200 rounded-lg p-4 bg-slate-50/70 space-y-3 text-xs">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <span className="font-bold text-slate-700 flex items-center space-x-1.5">
            <Filter className="w-3.5 h-3.5 text-blue-600" />
            <span>Historial y Filtros de Producciones ({filteredProductions.length})</span>
          </span>

          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              placeholder="Filtrar producto..."
              value={filterProduct}
              onChange={(e) => setFilterProduct(e.target.value)}
              className="border rounded px-2 py-1 bg-white text-xs"
            />
            <input
              type="text"
              placeholder="Filtrar sabor..."
              value={filterFlavor}
              onChange={(e) => setFilterFlavor(e.target.value)}
              className="border rounded px-2 py-1 bg-white text-xs"
            />
            <input
              type="date"
              value={filterDateFrom}
              onChange={(e) => setFilterDateFrom(e.target.value)}
              className="border rounded px-2 py-1 bg-white text-xs"
            />
            <input
              type="date"
              value={filterDateTo}
              onChange={(e) => setFilterDateTo(e.target.value)}
              className="border rounded px-2 py-1 bg-white text-xs"
            />
          </div>
        </div>

        <div className="overflow-x-auto border rounded-lg bg-white">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-gray-100 border-b text-[11px] font-semibold text-gray-600 uppercase">
                <th className="py-2 px-2.5">Orden</th>
                <th className="py-2 px-2.5">Fecha</th>
                <th className="py-2 px-2.5">Producto</th>
                <th className="py-2 px-2.5 text-right">Previsto</th>
                <th className="py-2 px-2.5 text-right">Real</th>
                <th className="py-2 px-2.5 text-right">Rend.</th>
                <th className="py-2 px-2.5 text-right">Costo Real (Bs.)</th>
                <th className="py-2 px-2.5">Estado</th>
                <th className="py-2 px-2.5 text-center">Receta Est.</th>
                <th className="py-2 px-2.5 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredProductions.length === 0 ? (
                <tr>
                  <td colSpan="10" className="py-4 text-center text-gray-400">
                    No hay órdenes de producción que coincidan con el filtro.
                  </td>
                </tr>
              ) : (
                filteredProductions.map((p) => {
                  const active = selectedProd?.id === p.id;
                  const canDelete = p.status !== 'CONFIRMADA' && !p.inventory_closed;
                  return (
                    <tr key={p.id} className={active ? 'bg-blue-50/70 font-medium' : 'hover:bg-gray-50'}>
                      <td className="py-2 px-2.5 font-mono font-bold text-blue-700">{p.production_code}</td>
                      <td className="py-2 px-2.5 text-gray-600">{p.production_date}</td>
                      <td className="py-2 px-2.5 font-bold text-gray-800">{p.product_name}</td>
                      <td className="py-2 px-2.5 text-right">
                        {Number(p.planned_total_qty || 0).toFixed(2)} {p.total_unit}
                      </td>
                      <td className="py-2 px-2.5 text-right font-bold text-emerald-700">
                        {Number(p.actual_total_qty || 0).toFixed(2)} {p.total_unit}
                      </td>
                      <td className="py-2 px-2.5 text-right font-semibold">
                        {Number(p.actual_yield_pct || 0).toFixed(1)}%
                      </td>
                      <td className="py-2 px-2.5 text-right font-bold">
                        Bs. {Number(p.actual_total_cost || 0).toFixed(2)}
                      </td>
                      <td className="py-2 px-2.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            p.status === 'CONFIRMADA'
                              ? 'bg-green-100 text-green-800'
                              : p.status === 'INSUMOS_RETIRADOS'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-200 text-slate-800'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-2 px-2.5 text-center">
                        {p.include_in_recipe_stats ? (
                          <span className="text-[10px] font-bold text-blue-700 bg-blue-100 px-1.5 py-0.5 rounded">
                            Incluida
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                            Excluida
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2.5 text-center">
                        <div className="inline-flex items-center space-x-1">
                          <button
                            type="button"
                            onClick={() => loadProductionDetail(p)}
                            className="inline-flex items-center space-x-1 bg-white border hover:bg-gray-100 text-gray-700 px-2 py-1 rounded text-[11px] font-semibold cursor-pointer"
                            title="Abrir detalle de la orden"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Abrir</span>
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleDeleteOrRevertProduction(p)}
                              className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                              title="Borrar y revertir orden no confirmada"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedProd && (
        <div className="border border-gray-200 rounded-lg p-5 bg-white space-y-5 text-xs">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b pb-3 gap-2">
            <div>
              <div className="flex items-center space-x-2">
                <h4 className="text-sm font-bold text-gray-800">
                  Orden {selectedProd.production_code} — {selectedProd.product_name}
                </h4>
                <span className="font-mono text-[10px] bg-slate-100 px-2 py-0.5 rounded">
                  Estado: {selectedProd.status}
                </span>
                {isConfirmed && (
                  <span className="inline-flex items-center space-x-1 text-[10px] font-bold bg-green-100 text-green-800 px-2 py-0.5 rounded">
                    <Lock className="w-3 h-3" />
                    <span>Cerrada</span>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-gray-500 mt-0.5">
                Receta: <strong>{selectedProd.recipes?.name || 'Manual'}</strong> | Origen inicial: <strong>{selectedProd.recommendation_source}</strong> ({selectedProd.sample_count_used} muestras)
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <h5 className="font-bold text-gray-700 uppercase text-[11px] tracking-wider">
              1. Producción Terminada Real por Sabor y Presentación
            </h5>
            <div className="overflow-x-auto border rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-gray-50 border-b text-[11px] text-gray-600 uppercase">
                    <th className="py-2 px-3">Sabor</th>
                    <th className="py-2 px-3">Presentación</th>
                    <th className="py-2 px-3 text-right">Volumen Ud.</th>
                    <th className="py-2 px-3 text-right">Previstas</th>
                    <th className="py-2 px-3 text-right">Producidas Reales</th>
                    <th className="py-2 px-3">Caducidad Lote</th>
                    <th className="py-2 px-3 text-right">Costo Asignado (Bs.)</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {presentations.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="py-3 text-center text-gray-400">
                        Sin presentaciones registradas para esta orden.
                      </td>
                    </tr>
                  ) : (
                    presentations.map((pr) => {
                      const actUnits = parseFloat(pr.actual_units || 0);
                      const totalUnits = presentations.reduce((s, x) => s + parseFloat(x.actual_units || 0), 0);
                      const estShare = totalUnits > 0 ? (actUnits / totalUnits) * actualTotalCost : 0;

                      return (
                        <tr key={pr.id}>
                          <td className="py-2 px-3 font-bold">{pr.flavor}</td>
                          <td className="py-2 px-3">{pr.presentation_label}</td>
                          <td className="py-2 px-3 text-right">
                            {Number(pr.unit_volume || 1).toFixed(2)} {selectedProd.total_unit}
                          </td>
                          <td className="py-2 px-3 text-right text-gray-600">{Number(pr.planned_units || 0)}</td>
                          <td className="py-2 px-3 text-right">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={isConfirmed}
                              value={pr.actual_units}
                              onChange={(e) => handlePresentationActualChange(pr.id, 'actual_units', e.target.value)}
                              className="w-24 border rounded p-1 text-right font-bold bg-white disabled:bg-gray-100"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="date"
                              disabled={isConfirmed}
                              value={pr.expiry_date || ''}
                              onChange={(e) => handlePresentationActualChange(pr.id, 'expiry_date', e.target.value)}
                              className="border rounded p-1 bg-white disabled:bg-gray-100"
                            />
                          </td>
                          <td className="py-2 px-3 text-right font-bold text-gray-800">
                            Bs. {Number(isConfirmed ? pr.allocated_cost : estShare).toFixed(2)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-2">
            <h5 className="font-bold text-gray-700 uppercase text-[11px] tracking-wider">
              2. Conciliación de Insumos (Previsto vs. Retirado vs. Consumido Real)
            </h5>
            <div className="overflow-x-auto border rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-800 text-white text-[10px] uppercase">
                    <th className="py-2 px-2.5">Insumo</th>
                    <th className="py-2 px-2.5 text-right">Calc. Receta</th>
                    <th className="py-2 px-2.5 text-right">Retirado</th>
                    <th className="py-2 px-2.5 text-right">Comprado</th>
                    <th className="py-2 px-2.5 text-right">Consumido Real</th>
                    <th className="py-2 px-2.5 text-right">Sobrante / Extra</th>
                    <th className="py-2 px-2.5">Observación Diferencia</th>
                    <th className="py-2 px-2.5 text-center">Compra Proceso</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {conciliations.length === 0 ? (
                    <tr>
                      <td colSpan="8" className="py-3 text-center text-gray-400">
                        Sin insumos asociados a esta orden.
                      </td>
                    </tr>
                  ) : (
                    conciliations.map((c) => {
                      const ret = parseFloat(c.returned_qty || 0);
                      const ext = parseFloat(c.extra_consumed_qty || 0);

                      return (
                        <tr key={c.id} className="hover:bg-gray-50">
                          <td className="py-2 px-2.5 font-bold text-gray-800">
                            {c.raw_materials?.name || 'Insumo'}
                            <span className="block text-[10px] font-normal text-gray-400">{c.unit}</span>
                          </td>
                          <td className="py-2 px-2.5 text-right text-gray-600">
                            {Number(c.calculated_qty || 0).toFixed(2)}
                          </td>
                          <td className="py-2 px-2.5 text-right font-semibold text-blue-700">
                            {Number(c.withdrawn_qty || 0).toFixed(2)}
                          </td>
                          <td className="py-2 px-2.5 text-right text-purple-700 font-semibold">
                            +{Number(c.purchased_during_qty || 0).toFixed(2)}
                          </td>
                          <td className="py-2 px-2.5 text-right">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={isConfirmed}
                              value={c.actual_consumed_qty}
                              onChange={(e) => handleConsumedChange(c.id, e.target.value)}
                              className="w-20 border rounded p-1 text-right font-bold bg-white disabled:bg-gray-100"
                            />
                          </td>
                          <td className="py-2 px-2.5 text-right font-bold">
                            {ret > 0.0001 && (
                              <span className="inline-flex items-center space-x-1 text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded text-[10px]">
                                <RotateCcw className="w-3 h-3" />
                                <span>Sobran {ret.toFixed(2)}</span>
                              </span>
                            )}
                            {ext > 0.0001 && (
                              <span className="inline-flex items-center space-x-1 text-red-700 bg-red-100 px-1.5 py-0.5 rounded text-[10px]">
                                <PlusCircle className="w-3 h-3" />
                                <span>Extra +{ext.toFixed(2)}</span>
                              </span>
                            )}
                            {ret <= 0.0001 && ext <= 0.0001 && (
                              <span className="text-gray-400 text-[10px]">Sin dif.</span>
                            )}
                          </td>
                          <td className="py-2 px-2.5">
                            <input
                              type="text"
                              disabled={isConfirmed}
                              value={c.observation || ''}
                              onChange={(e) => handleConcFieldChange(c.id, 'observation', e.target.value)}
                              placeholder="Motivo de sobrante, extra o variación..."
                              className="w-full border rounded p-1 bg-white disabled:bg-gray-100"
                            />
                          </td>
                          <td className="py-2 px-2.5 text-center">
                            <button
                              type="button"
                              disabled={isConfirmed}
                              onClick={() => openPurchaseModal(c)}
                              className="inline-flex items-center space-x-1 bg-purple-50 hover:bg-purple-100 disabled:opacity-40 text-purple-700 border border-purple-200 px-2 py-1 rounded text-[10px] font-semibold cursor-pointer"
                            >
                              <ShoppingBag className="w-3 h-3" />
                              <span>Comprar</span>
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

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
            <div>
              <span className="text-[10px] text-gray-500 block uppercase">Rendimiento Real</span>
              <span className="text-sm font-extrabold text-blue-700">
                {actualYieldPct.toFixed(1)}% ({actualProducedTotalQty.toFixed(1)} / {plannedTotal.toFixed(1)} {selectedProd.total_unit})
              </span>
            </div>
            <div>
              <span className="text-[10px] text-gray-500 block uppercase">Costo Estimado Total</span>
              <span className="text-sm font-bold text-gray-700">
                Bs. {Number(selectedProd.estimated_total_cost || 0).toFixed(2)}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-gray-500 block uppercase">Costo Real Total</span>
              <span className="text-sm font-extrabold text-emerald-700">
                Bs. {actualTotalCost.toFixed(2)}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-gray-500 block uppercase">Costo Real / {selectedProd.total_unit}</span>
              <span className="text-sm font-extrabold text-gray-900">
                Bs. {actualUnitCost.toFixed(2)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center border-t pt-4">
            <div className="md:col-span-7">
              <label className="block font-semibold mb-1">Observaciones Generales de Cierre</label>
              <input
                type="text"
                disabled={isConfirmed}
                value={closingObservations}
                onChange={(e) => setClosingObservations(e.target.value)}
                className="w-full border rounded p-2 bg-white disabled:bg-gray-100"
                placeholder="Notas finales de rendimiento, calidad o incidencias..."
              />
            </div>

            <div className="md:col-span-5 bg-blue-50/70 border border-blue-200 rounded-lg p-3">
              <label className="flex items-start space-x-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeInStats}
                  onChange={(e) => setIncludeInStats(e.target.checked)}
                  className="mt-0.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                <div>
                  <span className="font-bold text-blue-900 flex items-center space-x-1">
                    <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                    <span>Incluir esta producción en el cálculo del recetario</span>
                  </span>
                  <span className="block text-[10px] text-blue-800/80 mt-0.5">
                    Independiente del guardado. Si lo desactivas (ej. prueba experimental), no alimentará el promedio estadístico de 10 producciones.
                  </span>
                </div>
              </label>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2">
            {!isConfirmed && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleDeleteOrRevertProduction(selectedProd)}
                className="px-3 py-2 border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 rounded font-semibold cursor-pointer"
              >
                Anular y Borrar Orden
              </button>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveOrConfirm(false)}
              className="px-4 py-2 border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 rounded font-semibold cursor-pointer"
            >
              Guardar Borrador / Conciliación
            </button>

            {!isConfirmed && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveOrConfirm(true)}
                className="flex items-center justify-center space-x-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-semibold cursor-pointer shadow-sm"
              >
                <CheckCircle className="w-4 h-4" />
                <span>{saving ? 'Confirmando...' : 'Confirmar y Cerrar Producción'}</span>
              </button>
            )}
          </div>

          {allocations.length > 0 && (
            <div className="pt-3 border-t space-y-1.5">
              <h6 className="text-[11px] font-bold uppercase text-gray-600 flex items-center space-x-1">
                <History className="w-3.5 h-3.5" />
                <span>Trazabilidad de Lotes en esta Orden ({allocations.length})</span>
              </h6>
              <div className="overflow-x-auto border rounded-lg">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-gray-50 border-b text-gray-600">
                      <th className="py-1.5 px-2.5">Tipo</th>
                      <th className="py-1.5 px-2.5">Insumo</th>
                      <th className="py-1.5 px-2.5">Lote</th>
                      <th className="py-1.5 px-2.5 text-right">Cantidad</th>
                      <th className="py-1.5 px-2.5 text-right">P. Unit. (Bs.)</th>
                      <th className="py-1.5 px-2.5">Detalle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {allocations.map((al) => (
                      <tr key={al.id}>
                        <td className="py-1.5 px-2.5 font-mono font-bold text-[10px]">{al.allocation_type}</td>
                        <td className="py-1.5 px-2.5 font-semibold">{al.raw_materials?.name || 'Insumo'}</td>
                        <td className="py-1.5 px-2.5 font-mono">{al.lot_code}</td>
                        <td className="py-1.5 px-2.5 text-right font-bold">
                          {Number(al.quantity || 0).toFixed(2)} {al.raw_materials?.unit || ''}
                        </td>
                        <td className="py-1.5 px-2.5 text-right">Bs. {Number(al.unit_price || 0).toFixed(2)}</td>
                        <td className="py-1.5 px-2.5 text-gray-500">{al.notes || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {showPurchaseModal && purchaseTargetConc && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex justify-center items-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6 relative text-xs">
            <h4 className="text-sm font-bold text-gray-800 mb-3">
              Registrar Compra en Proceso — {purchaseTargetConc.raw_materials?.name}
            </h4>
            <form onSubmit={handleRegisterPurchaseDuringProduction} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Proveedor</label>
                <select
                  value={purchaseForm.supplier_id}
                  onChange={(e) => setPurchaseForm({ ...purchaseForm, supplier_id: e.target.value })}
                  className="w-full border rounded p-2 bg-white"
                >
                  <option value="">Sin especificar</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.business_name || s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Cantidad ({purchaseTargetConc.unit})</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={purchaseForm.quantity}
                    onChange={(e) => setPurchaseForm({ ...purchaseForm, quantity: e.target.value })}
                    className="w-full border rounded p-2 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Precio Unit. (Bs.)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={purchaseForm.unit_price}
                    onChange={(e) => setPurchaseForm({ ...purchaseForm, unit_price: e.target.value })}
                    className="w-full border rounded p-2"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Código de Lote</label>
                  <input
                    type="text"
                    required
                    value={purchaseForm.lot_code}
                    onChange={(e) => setPurchaseForm({ ...purchaseForm, lot_code: e.target.value })}
                    className="w-full border rounded p-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Fecha Caducidad</label>
                  <input
                    type="date"
                    value={purchaseForm.expiry_date}
                    onChange={(e) => setPurchaseForm({ ...purchaseForm, expiry_date: e.target.value })}
                    className="w-full border rounded p-2"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Observación</label>
                <input
                  type="text"
                  value={purchaseForm.notes}
                  onChange={(e) => setPurchaseForm({ ...purchaseForm, notes: e.target.value })}
                  className="w-full border rounded p-2"
                />
              </div>
              <div className="flex justify-end space-x-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setShowPurchaseModal(false)}
                  className="px-3 py-1.5 border rounded text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded font-semibold cursor-pointer"
                >
                  {saving ? 'Guardando...' : 'Registrar Compra y Aplicar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}