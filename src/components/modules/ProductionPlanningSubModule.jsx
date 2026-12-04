import React, { useEffect, useState } from 'react';
import { supabase } from '../../config/supabase';
import { computeAdaptiveRecipeRecommendation } from './RecipesSubModule';
import {
  ClipboardList, Plus, Trash2, Calculator, PackageMinus,
  AlertCircle, CheckCircle
} from 'lucide-react';

const generateOrderCode = () =>
  `OP-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;

const defaultPresentationForUnit = (unit) => {
  if (unit === 'kg') return '1 kg';
  if (unit === 'unidades') return '1 ud';
  return '1 L';
};

export default function ProductionPlanningSubModule({ userEmail = '', onProductionCreated }) {
  const [recipes, setRecipes] = useState([]);
  const [finishedProducts, setFinishedProducts] = useState([]);

  const [selectedRecipeId, setSelectedRecipeId] = useState('');
  const [selectedRecipe, setSelectedRecipe] = useState(null);

  const [productionCode, setProductionCode] = useState(() => generateOrderCode());
  const [productionDate, setProductionDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [observations, setObservations] = useState('');

  const [rows, setRows] = useState([
    {
      id: Date.now(),
      finished_product_id: '',
      flavor: 'Natural',
      presentation_label: '1 L',
      unit_volume: 1,
      planned_units: 100
    }
  ]);

  const [recommendation, setRecommendation] = useState(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [calculating, setCalculating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const loadInitialData = async () => {
    try {
      setLoadingCatalog(true);
      setErrorMsg(null);

      const [{ data: recData }, { data: prodData }] = await Promise.all([
        supabase.from('recipes').select('*').eq('is_active', true).order('name', { ascending: true }),
        supabase.from('finished_products').select('id, name, unit, price').order('name', { ascending: true })
      ]);

      const activeRecipes = recData || [];
      setRecipes(activeRecipes);
      setFinishedProducts(prodData || []);

      if (activeRecipes.length > 0) {
        const first = activeRecipes[0];
        setSelectedRecipeId(first.id);
        setSelectedRecipe(first);
        setRows([
          {
            id: Date.now(),
            finished_product_id: '',
            flavor: first.flavor || 'Natural',
            presentation_label: defaultPresentationForUnit(first.reference_unit),
            unit_volume: 1,
            planned_units: 100
          }
        ]);
      }
    } catch (err) {
      console.error('Error cargando datos de planificación:', err.message);
      setErrorMsg('No se pudieron cargar las recetas o el inventario.');
    } finally {
      setLoadingCatalog(false);
    }
  };

  useEffect(() => {
    loadInitialData();
  }, []);

  const plannedTotalQty = rows.reduce((acc, r) => {
    const vol = parseFloat(r.unit_volume || 0);
    const units = parseFloat(r.planned_units || 0);
    return acc + vol * units;
  }, 0);

  const recalculateRequirements = async (recipeObj = selectedRecipe, totalQty = plannedTotalQty) => {
    if (!recipeObj) {
      setRecommendation(null);
      return;
    }

    try {
      setCalculating(true);
      const { data: items, error } = await supabase
        .from('recipe_items')
        .select('*, raw_materials(id, name, stock, unit, unit_price, category)')
        .eq('recipe_id', recipeObj.id)
        .order('created_at', { ascending: true });

      if (error) throw error;

      const result = await computeAdaptiveRecipeRecommendation(recipeObj, items || [], totalQty);

      let estRawCost = 0;
      let estPkgCost = 0;

      const enriched = result.items.map((it) => {
        const mat = it.raw_materials || {};
        const available = parseFloat(mat.stock || 0);
        const required = parseFloat(it.recommended_qty || 0);
        const shortage = Math.max(0, required - available);
        const unitPrice = parseFloat(mat.unit_price || 0);
        const estCost = required * unitPrice;

        if (it.item_role === 'EMPAQUE') {
          estPkgCost += estCost;
        } else {
          estRawCost += estCost;
        }

        return {
          ...it,
          material_name: mat.name || 'Insumo',
          available_stock: available,
          shortage_qty: shortage,
          estimated_unit_price: unitPrice,
          estimated_cost: estCost
        };
      });

      setRecommendation({
        ...result,
        items: enriched,
        estimated_raw_material_cost: estRawCost,
        estimated_packaging_cost: estPkgCost,
        estimated_total_cost: estRawCost + estPkgCost
      });
    } catch (err) {
      console.error('Error calculando requerimientos:', err.message);
      setErrorMsg('No se pudieron calcular los requerimientos de materiales.');
    } finally {
      setCalculating(false);
    }
  };

  useEffect(() => {
    if (selectedRecipe) {
      recalculateRequirements(selectedRecipe, plannedTotalQty);
    }
  }, [selectedRecipe, plannedTotalQty]);

  const handleRecipeChange = (recipeId) => {
    setSelectedRecipeId(recipeId);
    const found = recipes.find((r) => r.id === recipeId) || null;
    setSelectedRecipe(found);
    if (found) {
      const presSug = defaultPresentationForUnit(found.reference_unit);
      setRows((prev) =>
        prev.map((row, idx) =>
          idx === 0
            ? {
                ...row,
                flavor: found.flavor || 'Natural',
                presentation_label: presSug
              }
            : row
        )
      );
    }
  };

  const addPresentationRow = () => {
    setRows((prev) => [
      ...prev,
      {
        id: Date.now() + Math.random(),
        finished_product_id: '',
        flavor: selectedRecipe?.flavor || 'Natural',
        presentation_label: defaultPresentationForUnit(selectedRecipe?.reference_unit),
        unit_volume: 1,
        planned_units: 50
      }
    ]);
  };

  const updateRow = (id, field, value) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  };

  const removeRow = (id) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const withdrawMaterialFEFO = async (productionId, conciliationId, item, qtyToWithdraw, actor, docNumber) => {
    const rawId = item.raw_material_id;
    const unit = item.unit;
    const unitPrice = parseFloat(item.estimated_unit_price || 0);

    const { data: lots, error: lotsErr } = await supabase
      .from('raw_material_lots')
      .select('*')
      .eq('raw_material_id', rawId)
      .gt('quantity', 0)
      .order('expiry_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true });

    if (lotsErr) throw lotsErr;

    let remaining = qtyToWithdraw;
    const allocationsToInsert = [];
    let primaryLotCode = 'SIN-LOTE';

    for (const lot of lots || []) {
      if (remaining <= 0) break;
      const lotQty = parseFloat(lot.quantity || 0);
      const take = Math.min(lotQty, remaining);
      if (take > 0) {
        if (primaryLotCode === 'SIN-LOTE') primaryLotCode = lot.lot_code;
        remaining -= take;

        const updatedLotQty = Math.max(0, lotQty - take);
        const { error: updLotErr } = await supabase
          .from('raw_material_lots')
          .update({ quantity: updatedLotQty })
          .eq('id', lot.id);
        if (updLotErr) throw updLotErr;

        allocationsToInsert.push({
          production_id: productionId,
          conciliation_id: conciliationId,
          raw_material_id: rawId,
          lot_id: lot.id,
          lot_code: lot.lot_code,
          allocation_type: 'RETIRO_INICIAL',
          quantity: take,
          unit_price: parseFloat(lot.unit_price || unitPrice),
          expiry_date: lot.expiry_date || null,
          notes: `Salida planificada FEFO (${docNumber})`
        });
      }
    }

    if (remaining > 0) {
      allocationsToInsert.push({
        production_id: productionId,
        conciliation_id: conciliationId,
        raw_material_id: rawId,
        lot_id: null,
        lot_code: 'SALDO-GENERAL',
        allocation_type: 'RETIRO_INICIAL',
        quantity: remaining,
        unit_price: unitPrice,
        expiry_date: null,
        notes: `Salida sin lote específico (${docNumber})`
      });
    }

    if (allocationsToInsert.length > 0) {
      const { error: allocErr } = await supabase
        .from('production_lot_allocations')
        .insert(allocationsToInsert);
      if (allocErr) throw allocErr;
    }

    const currentStock = parseFloat(item.available_stock || 0);
    const nextStock = Math.max(0, currentStock - qtyToWithdraw);
    const { error: matUpdErr } = await supabase
      .from('raw_materials')
      .update({ stock: nextStock, updated_at: new Date().toISOString() })
      .eq('id', rawId);
    if (matUpdErr) throw matUpdErr;

    const { error: movErr } = await supabase.from('inventory_movements').insert([{
      movement_type: 'EGRESO',
      document_number: docNumber,
      raw_material_id: rawId,
      lot_number: allocationsToInsert[0]?.lot_code || primaryLotCode,
      quantity: qtyToWithdraw,
      unit: unit,
      unit_price: unitPrice,
      total_price: qtyToWithdraw * unitPrice,
      notes: `Retiro de inventario para producción ${docNumber}`,
      user_email: actor
    }]);
    if (movErr) throw movErr;
  };

  const handleCreateAndWithdraw = async (withdrawInventoryNow = true) => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!selectedRecipe || !recommendation) {
      setErrorMsg('Selecciona una receta y define cantidades válidas.');
      return;
    }
    if (plannedTotalQty <= 0) {
      setErrorMsg('La cantidad total prevista debe ser mayor a 0.');
      return;
    }

    if (withdrawInventoryNow) {
      const insufficient = recommendation.items.filter(
        (it) => parseFloat(it.recommended_qty || 0) > parseFloat(it.available_stock || 0)
      );
      if (insufficient.length > 0) {
        const names = insufficient
          .map((i) => `${i.material_name} (faltan ${i.shortage_qty.toFixed(2)} ${i.unit})`)
          .join(', ');
        setErrorMsg(
          `Stock insuficiente para retiro inmediato: ${names}. Puedes guardar como "Guardar Planificación (Sin Retirar Aún)" o cargar stock en Almacén.`
        );
        return;
      }
    }

    try {
      setSubmitting(true);
      const actor = userEmail || 'sistema';
      const initialStatus = withdrawInventoryNow ? 'INSUMOS_RETIRADOS' : 'PLANIFICADA';
      const codeToUse = (productionCode || '').trim() || generateOrderCode();

      const { data: prodCreated, error: prodErr } = await supabase
        .from('productions')
        .insert([{
          production_code: codeToUse,
          production_date: productionDate,
          product_name: selectedRecipe.product_name,
          recipe_id: selectedRecipe.id,
          recommendation_source: recommendation.recommendation_source,
          sample_count_used: recommendation.sample_count_used,
          planned_total_qty: plannedTotalQty,
          actual_total_qty: 0,
          total_unit: selectedRecipe.reference_unit || 'litros',
          expected_yield_pct: 100,
          actual_yield_pct: 0,
          estimated_raw_material_cost: recommendation.estimated_raw_material_cost,
          estimated_packaging_cost: recommendation.estimated_packaging_cost,
          estimated_total_cost: recommendation.estimated_total_cost,
          actual_raw_material_cost: 0,
          actual_packaging_cost: 0,
          actual_total_cost: 0,
          actual_unit_cost: 0,
          status: initialStatus,
          include_in_recipe_stats: true,
          inventory_closed: false,
          observations: observations || null,
          created_by: actor
        }])
        .select()
        .single();

      if (prodErr) throw prodErr;

      const presRows = rows.map((r) => ({
        production_id: prodCreated.id,
        finished_product_id: r.finished_product_id || null,
        flavor: r.flavor || 'Natural',
        presentation_label: r.presentation_label || 'Unidad',
        unit_volume: parseFloat(r.unit_volume || 1),
        planned_units: parseFloat(r.planned_units || 0),
        actual_units: 0,
        lot_code: `${codeToUse}-${(r.flavor || 'NAT').slice(0, 3).toUpperCase()}`
      }));

      const { error: presErr } = await supabase.from('production_presentations').insert(presRows);
      if (presErr) throw presErr;

      for (const item of recommendation.items) {
        const calcQty = parseFloat(item.recommended_qty || 0);
        const withdrawnQty = withdrawInventoryNow ? calcQty : 0;

        const { data: concRow, error: concErr } = await supabase
          .from('production_material_conciliations')
          .insert([{
            production_id: prodCreated.id,
            raw_material_id: item.raw_material_id,
            item_role: item.item_role || 'MATERIA_PRIMA',
            unit: item.unit,
            calculated_qty: calcQty,
            reserved_qty: withdrawInventoryNow ? calcQty : 0,
            withdrawn_qty: withdrawnQty,
            actual_consumed_qty: withdrawnQty,
            returned_qty: 0,
            extra_consumed_qty: 0,
            purchased_during_qty: 0,
            waste_or_loss_qty: 0,
            estimated_unit_price: parseFloat(item.estimated_unit_price || 0),
            actual_total_cost: withdrawnQty * parseFloat(item.estimated_unit_price || 0),
            observation: null
          }])
          .select()
          .single();

        if (concErr) throw concErr;

        if (withdrawInventoryNow && withdrawnQty > 0) {
          await withdrawMaterialFEFO(
            prodCreated.id,
            concRow.id,
            item,
            withdrawnQty,
            actor,
            codeToUse
          );
        }
      }

      setSuccessMsg(
        withdrawInventoryNow
          ? `Producción ${codeToUse} creada e insumos retirados por FEFO. Ya puedes conciliarla en Conciliación e Historial.`
          : `Planificación ${codeToUse} guardada. Puedes abrirla en Conciliación e Historial o borrarla si no se realizará.`
      );

      setProductionCode(generateOrderCode());
      setObservations('');
      await loadInitialData();
      if (onProductionCreated) onProductionCreated();
    } catch (err) {
      console.error('Error al registrar planificación/salida:', err.message);
      setErrorMsg(err.message || 'No se pudo completar la operación de producción.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingCatalog) {
    return (
      <div className="flex items-center space-x-2 py-8 text-xs text-gray-500">
        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
        <span>Cargando datos de planificación...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-gray-200 pb-4">
        <h3 className="text-base font-bold text-gray-800 flex items-center space-x-2">
          <ClipboardList className="w-4 h-4 text-blue-600" />
          <span>Planificación de Producción, Requerimientos y Salida FEFO</span>
        </h3>
        <p className="text-xs text-gray-500">
          Define sabores, presentaciones y unidades previstas; revisa faltantes y costos estimados en Bs. antes de retirar inventario.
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

      {recipes.length === 0 ? (
        <div className="p-6 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
          Primero registra al menos una receta en la pestaña <strong>Recetarios</strong> para poder planificar producciones.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-lg border border-slate-200 text-xs">
            <div>
              <label className="block font-semibold mb-1">Código de Orden (Preliminar)</label>
              <input
                type="text"
                value={productionCode}
                onChange={(e) => setProductionCode(e.target.value)}
                className="w-full border rounded p-2 bg-white font-mono font-bold"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Fecha de Producción</label>
              <input
                type="date"
                value={productionDate}
                onChange={(e) => setProductionDate(e.target.value)}
                className="w-full border rounded p-2 bg-white"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-semibold mb-1">Receta / Formulación Base</label>
              <select
                value={selectedRecipeId}
                onChange={(e) => handleRecipeChange(e.target.value)}
                className="w-full border rounded p-2 bg-white font-semibold"
              >
                {recipes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.code} — {r.name} ({r.product_name} · {r.flavor} · Base {r.reference_quantity} {r.reference_unit})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="border border-gray-200 rounded-lg p-4 space-y-3">
            <div className="flex justify-between items-center">
              <h4 className="text-xs font-bold uppercase text-gray-700 tracking-wider">
                Desglose por Sabor y Presentación
              </h4>
              <button
                type="button"
                onClick={addPresentationRow}
                className="flex items-center space-x-1 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold px-3 py-1.5 rounded cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar Presentación</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-gray-50 border-b text-[11px] font-semibold text-gray-600 uppercase">
                    <th className="py-2 px-2">Sabor</th>
                    <th className="py-2 px-2">Presentación</th>
                    <th className="py-2 px-2 text-right">Volumen / Ud. ({selectedRecipe?.reference_unit || 'L'})</th>
                    <th className="py-2 px-2 text-right">Unidades Previstas</th>
                    <th className="py-2 px-2 text-right">Subtotal ({selectedRecipe?.reference_unit || 'L'})</th>
                    <th className="py-2 px-2">Producto en Almacén (Opcional)</th>
                    <th className="py-2 px-2 text-center">Quitar</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((row) => {
                    const subtotal = parseFloat(row.unit_volume || 0) * parseFloat(row.planned_units || 0);
                    return (
                      <tr key={row.id}>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={row.flavor}
                            onChange={(e) => updateRow(row.id, 'flavor', e.target.value)}
                            className="w-full border rounded p-1.5"
                            placeholder="Natural, Frutilla, Fresco..."
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={row.presentation_label}
                            onChange={(e) => updateRow(row.id, 'presentation_label', e.target.value)}
                            className="w-full border rounded p-1.5"
                            placeholder="1 L, 1.5 L, 500 g..."
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={row.unit_volume}
                            onChange={(e) => updateRow(row.id, 'unit_volume', e.target.value)}
                            className="w-24 border rounded p-1.5 text-right ml-auto block"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="number"
                            step="1"
                            min="0"
                            value={row.planned_units}
                            onChange={(e) => updateRow(row.id, 'planned_units', e.target.value)}
                            className="w-24 border rounded p-1.5 text-right font-bold ml-auto block"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-right font-bold text-blue-700">
                          {subtotal.toFixed(2)} {selectedRecipe?.reference_unit || 'litros'}
                        </td>
                        <td className="py-1.5 px-2">
                          <select
                            value={row.finished_product_id}
                            onChange={(e) => updateRow(row.id, 'finished_product_id', e.target.value)}
                            className="w-full border rounded p-1.5 bg-white text-[11px]"
                          >
                            <option value="">Vincular al cerrar...</option>
                            {finishedProducts.map((fp) => (
                              <option key={fp.id} value={fp.id}>
                                {fp.name} ({fp.unit})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <button
                            type="button"
                            disabled={rows.length <= 1}
                            onClick={() => removeRow(row.id)}
                            className="text-red-600 disabled:opacity-30 hover:bg-red-50 p-1 rounded cursor-pointer"
                            title={rows.length <= 1 ? 'Debe existir al menos una presentación' : 'Quitar fila'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center pt-3 border-t gap-2 text-xs">
              <span className="text-gray-500">
                Origen del cálculo: <strong>{recommendation?.recommendation_source || 'MANUAL'}</strong> ({recommendation?.sample_count_used || 0} producciones confirmadas incluidas)
              </span>
              <div className="text-sm font-bold text-gray-900 bg-blue-50 border border-blue-200 px-3 py-1.5 rounded">
                Cantidad Total Prevista: <span className="text-blue-700">{plannedTotalQty.toFixed(2)} {selectedRecipe?.reference_unit || 'litros'}</span>
              </div>
            </div>
          </div>

          {recommendation && (
            <div className="border border-gray-200 rounded-lg p-4 space-y-4">
              <div className="flex justify-between items-center">
                <h4 className="text-xs font-bold uppercase text-gray-700 flex items-center space-x-1.5">
                  <Calculator className="w-4 h-4 text-emerald-600" />
                  <span>Requerimientos de Materiales y Costos Estimados (Bs.)</span>
                </h4>
                {calculating && <span className="text-[11px] text-blue-600 font-semibold">Recalculando...</span>}
              </div>

              <div className="overflow-x-auto border rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-800 text-white text-[11px] uppercase">
                      <th className="py-2 px-3">Artículo</th>
                      <th className="py-2 px-3">Tipo</th>
                      <th className="py-2 px-3 text-right">Requerido</th>
                      <th className="py-2 px-3 text-right">Disponible</th>
                      <th className="py-2 px-3 text-right">Faltante / Comprar</th>
                      <th className="py-2 px-3 text-right">P. Ref. (Bs.)</th>
                      <th className="py-2 px-3 text-right">Costo Est. (Bs.)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {recommendation.items.map((it) => {
                      const hasShortage = it.shortage_qty > 0.0001;
                      return (
                        <tr key={it.raw_material_id} className={hasShortage ? 'bg-red-50/50' : 'hover:bg-gray-50'}>
                          <td className="py-2 px-3 font-bold text-gray-800">{it.material_name}</td>
                          <td className="py-2 px-3 text-[10px] font-bold text-gray-600">{it.item_role}</td>
                          <td className="py-2 px-3 text-right font-bold text-blue-700">
                            {it.recommended_qty.toFixed(2)} {it.unit}
                          </td>
                          <td className="py-2 px-3 text-right text-gray-700">
                            {it.available_stock.toFixed(2)} {it.unit}
                          </td>
                          <td className="py-2 px-3 text-right font-bold">
                            {hasShortage ? (
                              <span className="text-red-700 bg-red-100 px-2 py-0.5 rounded">
                                {it.shortage_qty.toFixed(2)} {it.unit}
                              </span>
                            ) : (
                              <span className="text-emerald-700">0.00 {it.unit}</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right">Bs. {it.estimated_unit_price.toFixed(2)}</td>
                          <td className="py-2 px-3 text-right font-bold">Bs. {it.estimated_cost.toFixed(2)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-gray-50 border">
                  <span className="text-gray-500 block text-[11px]">Costo Estimado Materias Primas</span>
                  <span className="text-sm font-bold text-gray-800">
                    Bs. {recommendation.estimated_raw_material_cost.toFixed(2)}
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-gray-50 border">
                  <span className="text-gray-500 block text-[11px]">Costo Estimado Materiales de Empaque</span>
                  <span className="text-sm font-bold text-gray-800">
                    Bs. {recommendation.estimated_packaging_cost.toFixed(2)}
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
                  <span className="text-emerald-800 block text-[11px] font-semibold">Costo Estimado Total</span>
                  <span className="text-base font-extrabold text-emerald-900">
                    Bs. {recommendation.estimated_total_cost.toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="text-xs">
                <label className="block font-semibold mb-1">Observaciones de Planificación</label>
                <input
                  type="text"
                  value={observations}
                  onChange={(e) => setObservations(e.target.value)}
                  className="w-full border rounded p-2"
                  placeholder="Notas iniciales de la orden de producción..."
                />
              </div>

              <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleCreateAndWithdraw(false)}
                  className="px-4 py-2 border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 rounded text-xs font-semibold cursor-pointer"
                >
                  Guardar Planificación (Sin Retirar Aún)
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleCreateAndWithdraw(true)}
                  className="flex items-center justify-center space-x-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-semibold cursor-pointer shadow-sm"
                >
                  <PackageMinus className="w-4 h-4" />
                  <span>{submitting ? 'Procesando...' : 'Aprobar y Retirar Insumos (FEFO)'}</span>
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}