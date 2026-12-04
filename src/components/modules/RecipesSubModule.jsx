import React, { useEffect, useState } from 'react';
import { supabase } from '../../config/supabase';
import {
  BookOpen, Plus, Edit, History, Sparkles, Sliders,
  AlertCircle, CheckCircle, X, Trash2, Layers
} from 'lucide-react';

/**
 * Calcula las cantidades recomendadas para una cantidad objetivo (targetQty)
 * aplicando la regla adaptativa:
 * - Si hay >= 10 producciones confirmadas con include_in_recipe_stats = true:
 *   usa el promedio normalizado por unidad de las 10 más recientes.
 * - Si hay < 10: usa la receta manual base como referencia principal e informa
 *   el promedio real parcial cuando existan producciones confirmadas.
 */
export async function computeAdaptiveRecipeRecommendation(recipe, recipeItems, targetQty) {
  const numericTarget = parseFloat(targetQty || 0);
  const refQty = parseFloat(recipe?.reference_quantity || 1) || 1;
  const scaleFactor = numericTarget / refQty;

  const { data: validProductions, error: prodErr } = await supabase
    .from('productions')
    .select('id, actual_total_qty, planned_total_qty, confirmed_at')
    .eq('recipe_id', recipe.id)
    .eq('status', 'CONFIRMADA')
    .eq('include_in_recipe_stats', true)
    .gt('actual_total_qty', 0)
    .order('confirmed_at', { ascending: false })
    .limit(10);

  if (prodErr) {
    console.error('Error consultando historial estadístico de receta:', prodErr.message);
  }

  const samples = validProductions || [];
  const sampleCount = samples.length;

  let concMap = {};
  if (sampleCount > 0) {
    const prodIds = samples.map((p) => p.id);
    const { data: concs } = await supabase
      .from('production_material_conciliations')
      .select('production_id, raw_material_id, actual_consumed_qty, item_role, unit')
      .in('production_id', prodIds);

    (concs || []).forEach((c) => {
      if (!concMap[c.raw_material_id]) concMap[c.raw_material_id] = [];
      concMap[c.raw_material_id].push(c);
    });
  }

  // Si hay 10 o más producciones válidas, el motor estadístico de 10 muestras toma el mando
  const useStatistical10 = sampleCount >= 10;
  const recommendationSource = useStatistical10
    ? 'ESTADISTICO_10'
    : sampleCount > 0
      ? 'ESTADISTICO_PARCIAL'
      : 'MANUAL';

  const itemsBreakdown = (recipeItems || []).map((item) => {
    const manualQty = parseFloat(item.quantity || 0);
    const manualScaledQty = manualQty * scaleFactor;

    let avgPerUnit = manualQty / refQty;
    let statScaledQty = manualScaledQty;
    let hasRealSample = false;

    const itemConcs = concMap[item.raw_material_id] || [];
    if (itemConcs.length > 0) {
      let totalNormalized = 0;
      let validSampleRows = 0;

      samples.forEach((prod) => {
        const match = itemConcs.find((c) => c.production_id === prod.id);
        const prodActual = parseFloat(prod.actual_total_qty || 0);
        if (match && prodActual > 0) {
          const realConsumed = parseFloat(match.actual_consumed_qty || 0);
          totalNormalized += realConsumed / prodActual;
          validSampleRows += 1;
        }
      });

      if (validSampleRows > 0) {
        hasRealSample = true;
        avgPerUnit = totalNormalized / validSampleRows;
        statScaledQty = avgPerUnit * numericTarget;
      }
    }

    const recommendedQty = useStatistical10 && hasRealSample ? statScaledQty : manualScaledQty;

    return {
      ...item,
      manual_qty_for_ref: manualQty,
      manual_scaled_qty: manualScaledQty,
      statistical_scaled_qty: statScaledQty,
      avg_per_unit: avgPerUnit,
      has_real_sample: hasRealSample,
      recommended_qty: recommendedQty
    };
  });

  return {
    recommendation_source: recommendationSource,
    sample_count_used: sampleCount,
    target_qty: numericTarget,
    items: itemsBreakdown
  };
}

export default function RecipesSubModule({ userEmail = '' }) {
  const [recipes, setRecipes] = useState([]);
  const [rawMaterials, setRawMaterials] = useState([]);
  const [selectedRecipe, setSelectedRecipe] = useState(null);
  const [recipeItems, setRecipeItems] = useState([]);
  const [recipeVersions, setRecipeVersions] = useState([]);
  const [statsSummary, setStatsSummary] = useState({
    sampleCount: 0,
    sourceLabel: 'Receta Manual / Estimada',
    sourceCode: 'MANUAL',
    itemsWithRealAvg: {}
  });

  const [simTargetQty, setSimTargetQty] = useState(100);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  // Modal Crear / Editar Receta
  const [showModal, setShowModal] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [recipeForm, setRecipeForm] = useState({
    id: null,
    code: '',
    name: '',
    product_name: 'Yogurt',
    flavor: 'Natural',
    reference_quantity: 100,
    reference_unit: 'litros',
    version_number: 1,
    notes: '',
    change_reason: ''
  });
  const [draftItems, setDraftItems] = useState([]);
  const [newIngredient, setNewIngredient] = useState({
    raw_material_id: '',
    item_role: 'MATERIA_PRIMA',
    quantity: '',
    unit: '',
    notes: ''
  });

  // Modal Historial de Versiones
  const [showVersionsModal, setShowVersionsModal] = useState(false);

  const loadCatalogAndRecipes = async (keepSelectedId = null) => {
    try {
      setLoading(true);
      setErrorMsg(null);

      const [{ data: mats, error: matErr }, { data: recs, error: recErr }] = await Promise.all([
        supabase.from('raw_materials').select('id, name, unit, unit_price, category').order('name', { ascending: true }),
        supabase.from('recipes').select('*').order('created_at', { ascending: false })
      ]);

      if (matErr) throw matErr;
      if (recErr) throw recErr;

      setRawMaterials(mats || []);
      setRecipes(recs || []);

      const targetRecipe =
        (keepSelectedId && (recs || []).find((r) => r.id === keepSelectedId)) ||
        selectedRecipe ||
        (recs && recs[0]) ||
        null;

      if (targetRecipe) {
        await selectRecipe(targetRecipe);
      } else {
        setSelectedRecipe(null);
        setRecipeItems([]);
        setRecipeVersions([]);
      }
    } catch (err) {
      console.error('Error cargando recetarios:', err.message);
      setErrorMsg('No se pudieron cargar los recetarios.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCatalogAndRecipes();
  }, []);

  const selectRecipe = async (recipe) => {
    if (!recipe) return;
    setSelectedRecipe(recipe);
    setSimTargetQty(recipe.reference_quantity || 100);

    const [{ data: items }, { data: versions }] = await Promise.all([
      supabase
        .from('recipe_items')
        .select('*, raw_materials(name, unit, unit_price, category)')
        .eq('recipe_id', recipe.id)
        .order('created_at', { ascending: true }),
      supabase
        .from('recipe_versions')
        .select('*')
        .eq('recipe_id', recipe.id)
        .order('version_number', { ascending: false })
    ]);

    const currentItems = items || [];
    setRecipeItems(currentItems);
    setRecipeVersions(versions || []);

    const calc = await computeAdaptiveRecipeRecommendation(
      recipe,
      currentItems,
      recipe.reference_quantity || 100
    );

    const mapByMat = {};
    calc.items.forEach((it) => {
      mapByMat[it.raw_material_id] = it;
    });

    setStatsSummary({
      sampleCount: calc.sample_count_used,
      sourceCode: calc.recommendation_source,
      sourceLabel:
        calc.recommendation_source === 'ESTADISTICO_10'
          ? 'Promedio Estadístico (Últimas 10 producciones válidas)'
          : calc.recommendation_source === 'ESTADISTICO_PARCIAL'
            ? `Referencia Manual + Promedio Real Parcial (${calc.sample_count_used}/10 muestras)`
            : 'Receta Manual / Estimada (Sin producciones confirmadas aún)',
      itemsWithRealAvg: mapByMat
    });
  };

  const openCreateRecipeModal = () => {
    setIsEditing(false);
    setErrorMsg(null);
    const defaultMat = rawMaterials[0];
    setRecipeForm({
      id: null,
      code: `REC-${Math.floor(100 + Math.random() * 900)}`,
      name: '',
      product_name: 'Yogurt',
      flavor: 'Natural',
      reference_quantity: 100,
      reference_unit: 'litros',
      version_number: 1,
      notes: '',
      change_reason: 'Formulación inicial manual'
    });
    setDraftItems([]);
    setNewIngredient({
      raw_material_id: defaultMat ? defaultMat.id : '',
      item_role: 'MATERIA_PRIMA',
      quantity: '',
      unit: defaultMat ? defaultMat.unit : 'litros',
      notes: ''
    });
    setShowModal(true);
  };

  const openEditRecipeModal = () => {
    if (!selectedRecipe) return;
    setIsEditing(true);
    setErrorMsg(null);
    const defaultMat = rawMaterials[0];
    setRecipeForm({
      id: selectedRecipe.id,
      code: selectedRecipe.code,
      name: selectedRecipe.name,
      product_name: selectedRecipe.product_name,
      flavor: selectedRecipe.flavor || 'Natural',
      reference_quantity: selectedRecipe.reference_quantity,
      reference_unit: selectedRecipe.reference_unit,
      version_number: selectedRecipe.version_number || 1,
      notes: selectedRecipe.notes || '',
      change_reason: ''
    });
    setDraftItems(
      recipeItems.map((it) => ({
        raw_material_id: it.raw_material_id,
        material_name: it.raw_materials?.name || 'Insumo',
        item_role: it.item_role || 'MATERIA_PRIMA',
        quantity: it.quantity,
        unit: it.unit,
        notes: it.notes || ''
      }))
    );
    setNewIngredient({
      raw_material_id: defaultMat ? defaultMat.id : '',
      item_role: 'MATERIA_PRIMA',
      quantity: '',
      unit: defaultMat ? defaultMat.unit : 'litros',
      notes: ''
    });
    setShowModal(true);
  };

  const handleIngredientSelectChange = (matId) => {
    const found = rawMaterials.find((m) => m.id === matId);
    setNewIngredient((prev) => ({
      ...prev,
      raw_material_id: matId,
      unit: found ? found.unit : prev.unit
    }));
  };

  const addDraftIngredient = () => {
    const qty = parseFloat(newIngredient.quantity);
    if (!newIngredient.raw_material_id || isNaN(qty) || qty <= 0) {
      setErrorMsg('Selecciona un insumo válido e indica una cantidad mayor a 0.');
      return;
    }
    const found = rawMaterials.find((m) => m.id === newIngredient.raw_material_id);
    setDraftItems((prev) => [
      ...prev,
      {
        raw_material_id: newIngredient.raw_material_id,
        material_name: found ? found.name : 'Insumo',
        item_role: newIngredient.item_role,
        quantity: qty,
        unit: newIngredient.unit || (found ? found.unit : 'unidades'),
        notes: newIngredient.notes || ''
      }
    ]);
    setNewIngredient((prev) => ({ ...prev, quantity: '', notes: '' }));
    setErrorMsg(null);
  };

  const removeDraftIngredient = (index) => {
    setDraftItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSaveRecipe = async (e) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (draftItems.length === 0) {
      setErrorMsg('Agrega al menos una materia prima, insumo o empaque a la receta.');
      return;
    }

    try {
      const refQty = parseFloat(recipeForm.reference_quantity || 100);
      const actor = userEmail || 'sistema';

      if (!isEditing) {
        const { data: created, error: recErr } = await supabase
          .from('recipes')
          .insert([{
            code: recipeForm.code,
            name: recipeForm.name,
            product_name: recipeForm.product_name,
            flavor: recipeForm.flavor || 'Natural',
            reference_quantity: refQty,
            reference_unit: recipeForm.reference_unit,
            version_number: 1,
            is_active: true,
            notes: recipeForm.notes,
            created_by: actor
          }])
          .select()
          .single();

        if (recErr) throw recErr;

        const rowsToInsert = draftItems.map((d) => ({
          recipe_id: created.id,
          raw_material_id: d.raw_material_id,
          item_role: d.item_role,
          quantity: parseFloat(d.quantity),
          unit: d.unit,
          notes: d.notes || null
        }));

        const { error: itemsErr } = await supabase.from('recipe_items').insert(rowsToInsert);
        if (itemsErr) throw itemsErr;

        await supabase.from('recipe_versions').insert([{
          recipe_id: created.id,
          version_number: 1,
          snapshot: {
            header: {
              code: recipeForm.code,
              name: recipeForm.name,
              product_name: recipeForm.product_name,
              flavor: recipeForm.flavor,
              reference_quantity: refQty,
              reference_unit: recipeForm.reference_unit,
              notes: recipeForm.notes
            },
            items: draftItems
          },
          change_reason: recipeForm.change_reason || 'Creación inicial de receta manual',
          changed_by: actor
        }]);

        setSuccessMsg(`Receta "${recipeForm.name}" (v1) creada correctamente.`);
        setShowModal(false);
        await loadCatalogAndRecipes(created.id);
      } else {
        const nextVersion = (parseInt(recipeForm.version_number || 1, 10)) + 1;

        const { error: updErr } = await supabase
          .from('recipes')
          .update({
            code: recipeForm.code,
            name: recipeForm.name,
            product_name: recipeForm.product_name,
            flavor: recipeForm.flavor || 'Natural',
            reference_quantity: refQty,
            reference_unit: recipeForm.reference_unit,
            version_number: nextVersion,
            notes: recipeForm.notes,
            updated_at: new Date().toISOString()
          })
          .eq('id', recipeForm.id);

        if (updErr) throw updErr;

        const { error: delErr } = await supabase
          .from('recipe_items')
          .delete()
          .eq('recipe_id', recipeForm.id);
        if (delErr) throw delErr;

        const rowsToInsert = draftItems.map((d) => ({
          recipe_id: recipeForm.id,
          raw_material_id: d.raw_material_id,
          item_role: d.item_role,
          quantity: parseFloat(d.quantity),
          unit: d.unit,
          notes: d.notes || null
        }));

        const { error: insErr } = await supabase.from('recipe_items').insert(rowsToInsert);
        if (insErr) throw insErr;

        await supabase.from('recipe_versions').insert([{
          recipe_id: recipeForm.id,
          version_number: nextVersion,
          snapshot: {
            header: {
              code: recipeForm.code,
              name: recipeForm.name,
              product_name: recipeForm.product_name,
              flavor: recipeForm.flavor,
              reference_quantity: refQty,
              reference_unit: recipeForm.reference_unit,
              notes: recipeForm.notes
            },
            items: draftItems
          },
          change_reason: recipeForm.change_reason || `Actualización a versión v${nextVersion}`,
          changed_by: actor
        }]);

        setSuccessMsg(`Receta actualizada a la versión v${nextVersion}. Historial de producciones preservado.`);
        setShowModal(false);
        await loadCatalogAndRecipes(recipeForm.id);
      }
    } catch (err) {
      console.error('Error guardando receta:', err.message);
      setErrorMsg(err.message || 'No se pudo guardar la receta.');
    }
  };

  const simFactor =
    selectedRecipe && parseFloat(selectedRecipe.reference_quantity || 1) > 0
      ? parseFloat(simTargetQty || 0) / parseFloat(selectedRecipe.reference_quantity || 1)
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-gray-200 pb-4">
        <div>
          <h3 className="text-base font-bold text-gray-800 flex items-center space-x-2">
            <BookOpen className="w-4 h-4 text-blue-600" />
            <span>Recetarios y Cálculo Adaptativo</span>
          </h3>
          <p className="text-xs text-gray-500">
            Define formulaciones manuales/estimadas, consulta versiones y contrasta promedios de las últimas 10 producciones confirmadas.
          </p>
        </div>

        <button
          onClick={openCreateRecipeModal}
          className="flex items-center space-x-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-3.5 py-2 rounded transition cursor-pointer shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>Nueva Receta</span>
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

      {loading ? (
        <div className="flex items-center space-x-2 py-8 text-xs text-gray-500">
          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
          <span>Cargando recetarios...</span>
        </div>
      ) : recipes.length === 0 ? (
        <div className="text-center py-10 border border-dashed border-gray-300 rounded-lg bg-gray-50">
          <p className="text-xs text-gray-600 font-medium mb-2">Aún no hay recetarios registrados en el sistema.</p>
          <button
            onClick={openCreateRecipeModal}
            className="inline-flex items-center space-x-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-3 py-1.5 rounded cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Crear primera receta</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Lista lateral de recetas / variantes */}
          <div className="lg:col-span-4 space-y-2">
            <p className="text-[11px] font-bold uppercase text-gray-500 tracking-wider">
              Formulaciones Registradas ({recipes.length})
            </p>
            <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
              {recipes.map((rec) => {
                const active = selectedRecipe?.id === rec.id;
                return (
                  <button
                    key={rec.id}
                    onClick={() => selectRecipe(rec)}
                    className={`w-full text-left p-3 rounded-lg border transition cursor-pointer ${
                      active
                        ? 'bg-blue-50 border-blue-400 shadow-xs'
                        : 'bg-white border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <span className="font-mono text-[10px] font-bold text-blue-700 bg-blue-100/70 px-1.5 py-0.5 rounded">
                        {rec.code} · v{rec.version_number || 1}
                      </span>
                      <span className="text-[10px] font-semibold text-gray-500">
                        Base: {rec.reference_quantity} {rec.reference_unit}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-gray-800 mt-1.5">{rec.name}</p>
                    <p className="text-[11px] text-gray-500">
                      {rec.product_name} — Sabor: <span className="font-semibold text-gray-700">{rec.flavor || 'Natural'}</span>
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Detalle de la receta seleccionada y comparativa manual vs adaptativa */}
          {selectedRecipe && (
            <div className="lg:col-span-8 border border-gray-200 rounded-lg p-4 bg-white space-y-4">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-gray-100 pb-3">
                <div>
                  <div className="flex items-center space-x-2 flex-wrap">
                    <h4 className="text-sm font-bold text-gray-800">{selectedRecipe.name}</h4>
                    <span className="text-[10px] font-mono bg-gray-100 text-gray-700 px-2 py-0.5 rounded">
                      Versión v{selectedRecipe.version_number || 1}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Producto: <strong>{selectedRecipe.product_name}</strong> | Sabor: <strong>{selectedRecipe.flavor}</strong> | Referencia: <strong>{selectedRecipe.reference_quantity} {selectedRecipe.reference_unit}</strong>
                  </p>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => setShowVersionsModal(true)}
                    className="flex items-center space-x-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold px-2.5 py-1.5 rounded cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>Versiones ({recipeVersions.length})</span>
                  </button>
                  <button
                    onClick={openEditRecipeModal}
                    className="flex items-center space-x-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-semibold px-2.5 py-1.5 rounded cursor-pointer"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    <span>Editar Receta</span>
                  </button>
                </div>
              </div>

              {/* Indicador de origen y regla de 10 producciones */}
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-col md:flex-row justify-between items-start md:items-center gap-3 text-xs">
                <div className="flex items-start space-x-2">
                  <Sparkles className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
                  <div>
                    <p className="font-bold text-slate-800">Origen actual: {statsSummary.sourceLabel}</p>
                    <p className="text-[11px] text-slate-600">
                      Muestras válidas confirmadas incluidas en estadística: <strong>{statsSummary.sampleCount} de 10</strong>.
                      {statsSummary.sampleCount < 10
                        ? ' Se mantiene la receta manual como referencia hasta completar 10 producciones confirmadas.'
                        : ' Recomendación calculada con las 10 producciones reales más recientes.'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center space-x-2 flex-shrink-0">
                  <Sliders className="w-3.5 h-3.5 text-gray-500" />
                  <label htmlFor="sim_qty" className="text-[11px] font-semibold text-gray-700">
                    Proyectar ({selectedRecipe.reference_unit}):
                  </label>
                  <input
                    id="sim_qty"
                    type="number"
                    min="0"
                    step="1"
                    value={simTargetQty}
                    onChange={(e) => setSimTargetQty(e.target.value)}
                    className="w-24 border border-gray-300 rounded px-2 py-1 text-xs font-bold text-right bg-white"
                  />
                </div>
              </div>

              {/* Tabla de insumos de la receta */}
              <div className="overflow-x-auto border border-gray-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200 text-[11px] font-semibold text-gray-600 uppercase">
                      <th className="py-2 px-3">Insumo / Material</th>
                      <th className="py-2 px-3">Rol</th>
                      <th className="py-2 px-3 text-right">Manual (Base {selectedRecipe.reference_quantity})</th>
                      <th className="py-2 px-3 text-right">Manual Proyectado ({simTargetQty || 0})</th>
                      <th className="py-2 px-3 text-right">Prom. Real / Ud.</th>
                      <th className="py-2 px-3 text-right">Recomendado ({simTargetQty || 0})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {recipeItems.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="py-4 text-center text-gray-400">
                          Esta receta no tiene ingredientes registrados.
                        </td>
                      </tr>
                    ) : (
                      recipeItems.map((it) => {
                        const manualBase = parseFloat(it.quantity || 0);
                        const manualProj = manualBase * simFactor;
                        const statInfo = statsSummary.itemsWithRealAvg[it.raw_material_id];
                        const hasReal = !!statInfo?.has_real_sample;
                        const avgUnit = hasReal ? statInfo.avg_per_unit : manualBase / (parseFloat(selectedRecipe.reference_quantity || 1) || 1);
                        const statProj = avgUnit * parseFloat(simTargetQty || 0);
                        const finalRecommended =
                          statsSummary.sourceCode === 'ESTADISTICO_10' && hasReal ? statProj : manualProj;

                        return (
                          <tr key={it.id} className="hover:bg-gray-50">
                            <td className="py-2 px-3 font-bold text-gray-800">
                              {it.raw_materials?.name || 'Insumo'}
                              {it.notes && <span className="block text-[10px] font-normal text-gray-500">{it.notes}</span>}
                            </td>
                            <td className="py-2 px-3">
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                it.item_role === 'EMPAQUE'
                                  ? 'bg-purple-100 text-purple-800'
                                  : 'bg-blue-100 text-blue-800'
                              }`}>
                                {it.item_role === 'EMPAQUE' ? 'EMPAQUE' : 'MATERIA PRIMA'}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-right font-medium text-gray-700">
                              {manualBase.toFixed(2)} {it.unit}
                            </td>
                            <td className="py-2 px-3 text-right text-gray-600">
                              {manualProj.toFixed(2)} {it.unit}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-[11px] text-slate-700">
                              {hasReal ? `${avgUnit.toFixed(4)} ${it.unit}` : 'Sin datos reales'}
                            </td>
                            <td className="py-2 px-3 text-right font-bold text-blue-700">
                              {finalRecommended.toFixed(2)} {it.unit}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {selectedRecipe.notes && (
                <p className="text-[11px] text-gray-500 bg-gray-50 p-2.5 rounded border border-gray-100">
                  <strong>Notas de formulación:</strong> {selectedRecipe.notes}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* MODAL CREAR / EDITAR RECETA */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex justify-center items-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl p-6 relative max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-3 mb-4">
              <h4 className="text-sm font-bold text-gray-800">
                {isEditing
                  ? `Editar Receta "${recipeForm.name}" (Pasará a v${(parseInt(recipeForm.version_number || 1, 10)) + 1})`
                  : 'Nueva Receta Manual / Estimada'}
              </h4>
              <button onClick={() => setShowModal(false)} className="text-gray-400 hover:text-gray-600 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRecipe} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Código</label>
                  <input
                    type="text"
                    required
                    value={recipeForm.code}
                    onChange={(e) => setRecipeForm({ ...recipeForm, code: e.target.value })}
                    className="w-full border rounded p-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Nombre de Receta</label>
                  <input
                    type="text"
                    required
                    value={recipeForm.name}
                    onChange={(e) => setRecipeForm({ ...recipeForm, name: e.target.value })}
                    className="w-full border rounded p-2"
                    placeholder="Yogurt Frutilla Variante A"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Producto</label>
                  <input
                    type="text"
                    required
                    value={recipeForm.product_name}
                    onChange={(e) => setRecipeForm({ ...recipeForm, product_name: e.target.value })}
                    className="w-full border rounded p-2"
                    placeholder="Yogurt"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Sabor</label>
                  <input
                    type="text"
                    required
                    value={recipeForm.flavor}
                    onChange={(e) => setRecipeForm({ ...recipeForm, flavor: e.target.value })}
                    className="w-full border rounded p-2"
                    placeholder="Frutilla, Durazno, Coco..."
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Cantidad de Referencia</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={recipeForm.reference_quantity}
                    onChange={(e) => setRecipeForm({ ...recipeForm, reference_quantity: e.target.value })}
                    className="w-full border rounded p-2 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Unidad de Referencia</label>
                  <input
                    type="text"
                    required
                    value={recipeForm.reference_unit}
                    onChange={(e) => setRecipeForm({ ...recipeForm, reference_unit: e.target.value })}
                    className="w-full border rounded p-2"
                    placeholder="litros"
                  />
                </div>
              </div>

              {/* Agregar ingrediente o empaque */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                <p className="font-bold text-slate-700 flex items-center space-x-1">
                  <Layers className="w-3.5 h-3.5 text-blue-600" />
                  <span>Agregar Materia Prima, Insumo o Empaque (para {recipeForm.reference_quantity || 0} {recipeForm.reference_unit})</span>
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-semibold mb-1">Insumo / Material</label>
                    <select
                      value={newIngredient.raw_material_id}
                      onChange={(e) => handleIngredientSelectChange(e.target.value)}
                      className="w-full border rounded p-1.5 bg-white"
                    >
                      <option value="">Seleccionar...</option>
                      {rawMaterials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.unit})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-semibold mb-1">Tipo</label>
                    <select
                      value={newIngredient.item_role}
                      onChange={(e) => setNewIngredient({ ...newIngredient, item_role: e.target.value })}
                      className="w-full border rounded p-1.5 bg-white"
                    >
                      <option value="MATERIA_PRIMA">Materia Prima / Insumo</option>
                      <option value="EMPAQUE">Material de Empaque</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold mb-1">Cantidad</label>
                    <input
                      type="number"
                      step="0.0001"
                      min="0"
                      value={newIngredient.quantity}
                      onChange={(e) => setNewIngredient({ ...newIngredient, quantity: e.target.value })}
                      className="w-full border rounded p-1.5 bg-white"
                      placeholder="0.00"
                    />
                  </div>

                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-semibold mb-1">Unidad</label>
                    <input
                      type="text"
                      value={newIngredient.unit}
                      onChange={(e) => setNewIngredient({ ...newIngredient, unit: e.target.value })}
                      className="w-full border rounded p-1.5 bg-white"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      onClick={addDraftIngredient}
                      className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-1.5 px-2 rounded cursor-pointer"
                    >
                      + Añadir
                    </button>
                  </div>
                </div>

                {draftItems.length > 0 && (
                  <div className="border rounded bg-white overflow-x-auto mt-2">
                    <table className="w-full text-left text-[11px]">
                      <thead>
                        <tr className="bg-gray-100 border-b text-gray-600">
                          <th className="py-1.5 px-2">Artículo</th>
                          <th className="py-1.5 px-2">Rol</th>
                          <th className="py-1.5 px-2 text-right">Cantidad</th>
                          <th className="py-1.5 px-2 text-center">Quitar</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {draftItems.map((d, idx) => (
                          <tr key={idx}>
                            <td className="py-1.5 px-2 font-semibold">{d.material_name}</td>
                            <td className="py-1.5 px-2 text-gray-500">{d.item_role}</td>
                            <td className="py-1.5 px-2 text-right font-bold">
                              {d.quantity} {d.unit}
                            </td>
                            <td className="py-1.5 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => removeDraftIngredient(idx)}
                                className="text-red-600 hover:bg-red-50 p-1 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">
                    {isEditing ? 'Motivo del cambio de versión' : 'Motivo / Origen de formulación'}
                  </label>
                  <input
                    type="text"
                    required={isEditing}
                    value={recipeForm.change_reason}
                    onChange={(e) => setRecipeForm({ ...recipeForm, change_reason: e.target.value })}
                    className="w-full border rounded p-2"
                    placeholder="Ej. Ajuste de dulzor o nueva prueba de laboratorio"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Observaciones generales</label>
                  <input
                    type="text"
                    value={recipeForm.notes}
                    onChange={(e) => setRecipeForm({ ...recipeForm, notes: e.target.value })}
                    className="w-full border rounded p-2"
                    placeholder="Notas opcionales..."
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-3 py-1.5 border rounded text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded font-semibold cursor-pointer"
                >
                  {isEditing ? 'Guardar Nueva Versión' : 'Guardar Receta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL HISTORIAL DE VERSIONES */}
      {showVersionsModal && selectedRecipe && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex justify-center items-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl p-6 relative max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-3 mb-4">
              <h4 className="text-sm font-bold text-gray-800">
                Historial de Versiones — {selectedRecipe.name} ({selectedRecipe.code})
              </h4>
              <button onClick={() => setShowVersionsModal(false)} className="text-gray-400 hover:text-gray-600 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {recipeVersions.length === 0 ? (
              <p className="text-xs text-gray-500 py-4">No hay versiones históricas registradas aún.</p>
            ) : (
              <div className="space-y-3 text-xs">
                {recipeVersions.map((ver) => (
                  <div key={ver.id} className="border border-gray-200 rounded-lg p-3 bg-gray-50">
                    <div className="flex justify-between items-center mb-1">
                      <span className="font-bold text-blue-700">Versión v{ver.version_number}</span>
                      <span className="text-[11px] text-gray-500">
                        {new Date(ver.created_at).toLocaleString()} · {ver.changed_by || 'sistema'}
                      </span>
                    </div>
                    <p className="text-gray-700 font-medium mb-2">
                      Motivo: <span className="font-normal">{ver.change_reason || 'Sin especificar'}</span>
                    </p>
                    <div className="bg-white border rounded p-2 text-[11px] text-gray-600">
                      Base: {ver.snapshot?.header?.reference_quantity} {ver.snapshot?.header?.reference_unit} | Ingredientes:{' '}
                      {(ver.snapshot?.items || [])
                        .map((i) => `${i.material_name} (${i.quantity} ${i.unit})`)
                        .join(', ')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}