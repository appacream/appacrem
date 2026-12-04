import React, { useEffect, useState } from 'react';
import { logSystemAudit } from '../../utils/auditLogger';
import { supabase } from '../../config/supabase';
import { 
  Boxes, PackageCheck, Contact2, Plus, Minus, Search, AlertCircle, 
  CheckCircle, Edit, Trash2, History, Upload, Download, Layers, ChevronDown, ChevronUp 
} from 'lucide-react';

export default function AlmacenModule({ subTab = 'almacen_insumos' }) {
  const getSubViewFromTab = (tab) => {
    if (tab === 'almacen_productos') return 'productos';
    if (tab === 'almacen_proveedores') return 'proveedores';
    return 'insumos';
  };

  const [activeSubView, setActiveSubView] = useState(getSubViewFromTab(subTab));
  const [searchTerm, setSearchTerm] = useState('');
  const [userEmail, setUserEmail] = useState('');

  // Listados principales
  const [insumos, setInsumos] = useState([]);
  const [productos, setProductos] = useState([]);
  const [proveedores, setProveedores] = useState([]);
  
  // Lotes (Sub-partidas FEFO)
  const [insumoLots, setInsumoLots] = useState([]);
  const [productLots, setProductLots] = useState([]);
  const [expandedItems, setExpandedItems] = useState({}); // { id: boolean }

  // Kardex
  const [insumosMovements, setInsumosMovements] = useState([]);
  const [productsMovements, setProductsMovements] = useState([]);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  // Modales
  const [showModal, setShowModal] = useState(false);
  const [formType, setFormType] = useState(''); 
  const [formData, setFormData] = useState({});

  // Modal CSV Import
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [csvPreviewData, setCsvPreviewData] = useState([]);
  const [csvTargetType, setCsvTargetType] = useState('');
  const [isImportingCsv, setIsImportingCsv] = useState(false);

  useEffect(() => {
    setActiveSubView(getSubViewFromTab(subTab));
  }, [subTab]);

  useEffect(() => {
    async function getUser() {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user?.email) setUserEmail(session.user.email);
    }
    getUser();
  }, []);

  const toggleExpand = (id) => {
    setExpandedItems(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const fetchSubViewData = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);

      const { data: provData } = await supabase.from('suppliers').select('*').order('name', { ascending: true });
      setProveedores(provData || []);

      if (activeSubView === 'insumos') {
        const { data: rawData, error: rawErr } = await supabase
          .from('raw_materials')
          .select('*, suppliers(name, business_name)')
          .order('name', { ascending: true });
        if (rawErr) throw rawErr;

        // Cargar lotes ordenados por fecha de caducidad más próxima (FEFO)
        const { data: lotsData, error: lotsErr } = await supabase
          .from('raw_material_lots')
          .select('*')
          .gt('quantity', 0)
          .order('expiry_date', { ascending: true, nullsFirst: false });
        if (lotsErr) throw lotsErr;

        const { data: movData, error: movErr } = await supabase
          .from('inventory_movements')
          .select('*, raw_materials(name)')
          .order('created_at', { ascending: false })
          .limit(60);
        if (movErr) throw movErr;

        setInsumos(rawData || []);
        setInsumoLots(lotsData || []);
        setInsumosMovements(movData || []);
      } else if (activeSubView === 'productos') {
        const { data: prodData, error: prodErr } = await supabase
          .from('finished_products')
          .select('*')
          .order('name', { ascending: true });
        if (prodErr) throw prodErr;

        // Cargar lotes de productos ordenados por FEFO
        const { data: pLotsData, error: pLotsErr } = await supabase
          .from('finished_product_lots')
          .select('*')
          .gt('quantity', 0)
          .order('expiry_date', { ascending: true, nullsFirst: false });
        if (pLotsErr) throw pLotsErr;

        const { data: movData, error: movErr } = await supabase
          .from('finished_products_movements')
          .select('*, finished_products(name)')
          .order('created_at', { ascending: false })
          .limit(60);
        if (movErr) throw movErr;

        setProductos(prodData || []);
        setProductLots(pLotsData || []);
        setProductsMovements(movData || []);
      }
    } catch (err) {
      console.error('Error al cargar almacén:', err.message);
      setErrorMsg('No se pudieron obtener los datos de almacén.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSubViewData();
  }, [activeSubView]);

  const openCreateModal = (type, extraData = null) => {
    setFormType(type);
    setErrorMsg(null);
    setSuccessMsg(null);
    const today = new Date().toISOString().split('T')[0];

    if (type === 'insumo') {
      setFormData({ 
        name: '', category: 'materia prima', stock: 0, unit: 'litros', 
        min_stock: 10, supplier_id: '', unit_price: 0, document_number: 'INV-INICIAL', 
        lot_number: `LOTE-${Math.floor(100 + Math.random() * 900)}`, 
        purchase_date: today, expiry_date: '', notes: 'Registro inicial de catálogo' 
      });
    } else if (type === 'editar_insumo' && extraData) {
      setFormData({ ...extraData, notes: '' });
    } else if (type === 'producto') {
      setFormData({ 
        name: '', description: '', stock: 0, unit: 'unidades', price: 0.00, min_stock: 10,
        lot_number: `LPROD-${Math.floor(100 + Math.random() * 900)}`, 
        expiry_date: '', notes: 'Alta inicial de producto terminado' 
      });
    } else if (type === 'editar_producto' && extraData) {
      setFormData({ ...extraData, notes: '' });
    } else if (type === 'proveedor') {
      setFormData({ 
        code: '', name: '', business_name: '', provider_type: 'Insumos', 
        city: 'Cochabamba', phone: '', email: '', contact_person: '', 
        rating: 'Bueno', senasag_status: 'Vigente' 
      });
    } else if (type === 'editar_proveedor' && extraData) {
      setFormData({ ...extraData });
    } else if (type === 'movimiento_insumo' && extraData) {
      const itemLots = insumoLots.filter(l => l.raw_material_id === extraData.id);
      const firstFefoLot = itemLots.length > 0 ? itemLots[0].lot_code : '';

      setFormData({
        raw_material_id: extraData.id,
        raw_material_name: extraData.name,
        movement_type: 'EGRESO',
        document_number: 'OP-0001',
        lot_number: firstFefoLot, // Sugiere automáticamente el lote más próximo a caducar (FEFO)
        quantity: 1,
        unit: extraData.unit,
        unit_price: extraData.unit_price || 0,
        purchase_date: today,
        expiry_date: '',
        notes: '',
        current_stock: extraData.stock,
        available_lots: itemLots
      });
    } else if (type === 'movimiento_producto' && extraData) {
      const pLots = productLots.filter(l => l.finished_product_id === extraData.id);
      const firstFefoLot = pLots.length > 0 ? pLots[0].lot_code : `LPROD-${Math.floor(100 + Math.random() * 900)}`;

      setFormData({
        finished_product_id: extraData.id,
        finished_product_name: extraData.name,
        movement_type: 'SALIDA_VENTA',
        lot_number: firstFefoLot,
        quantity: 1,
        unit: extraData.unit,
        unit_price: extraData.price,
        expiry_date: '',
        destination: 'Cliente / Tienda',
        status: 'Vendido',
        notes: '',
        current_stock: extraData.stock,
        available_lots: pLots
      });
    }
    setShowModal(true);
  };

  // Lógica FEFO: Descontar cantidad empezando por los lotes que caducan primero
  const deductLotsFEFO = async (tableName, foreignKeyCol, parentId, qtyToDeduct, preferredLotCode = '') => {
    const { data: lots } = await supabase
      .from(tableName)
      .select('*')
      .eq(foreignKeyCol, parentId)
      .gt('quantity', 0)
      .order('expiry_date', { ascending: true, nullsFirst: false });

    if (!lots || lots.length === 0) return;

    // Si el usuario eligió un lote específico, lo ponemos primero en la cola de descuento
    let orderedLots = [...lots];
    if (preferredLotCode) {
      const idx = orderedLots.findIndex(l => l.lot_code === preferredLotCode);
      if (idx > 0) {
        const [selected] = orderedLots.splice(idx, 1);
        orderedLots.unshift(selected);
      }
    }

    let remaining = qtyToDeduct;
    for (const lot of orderedLots) {
      if (remaining <= 0) break;
      const deduct = Math.min(lot.quantity, remaining);
      const newLotQty = lot.quantity - deduct;
      remaining -= deduct;

      await supabase.from(tableName).update({ quantity: newLotQty }).eq('id', lot.id);
    }
  };

  const handleSaveItem = async (e) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      // 1. CREAR NUEVO INSUMO
      if (formType === 'insumo') {
        const initialStock = parseFloat(formData.stock || 0);
        const unitPrice = parseFloat(formData.unit_price || 0);

        const { data: newRaw, error: rawErr } = await supabase.from('raw_materials').insert([{
          name: formData.name,
          category: formData.category,
          stock: initialStock,
          unit: formData.unit,
          min_stock: parseFloat(formData.min_stock || 10),
          unit_price: unitPrice,
          supplier_id: formData.supplier_id || null,
          purchase_date: formData.purchase_date || null,
          expiry_date: formData.expiry_date || null
        }]).select().single();

        if (rawErr) throw rawErr;

        if (newRaw && initialStock > 0) {
          // Crear el primer lote
          await supabase.from('raw_material_lots').insert([{
            raw_material_id: newRaw.id,
            lot_code: formData.lot_number || 'LOTE-001',
            quantity: initialStock,
            unit_price: unitPrice,
            purchase_date: formData.purchase_date || null,
            expiry_date: formData.expiry_date || null
          }]);

          // Registrar en Kardex
          await supabase.from('inventory_movements').insert([{
            movement_type: 'INGRESO',
            document_number: formData.document_number || 'INV-INICIAL',
            raw_material_id: newRaw.id,
            lot_number: formData.lot_number || 'LOTE-001',
            quantity: initialStock,
            unit: formData.unit,
            unit_price: unitPrice,
            total_price: initialStock * unitPrice,
            notes: formData.notes || 'Alta inicial en inventario',
            user_email: userEmail || 'sistema'
          }]);
        }
      } 
      
      // 2. EDITAR INSUMO EXISTENTE (CON AUDITORÍA)
      else if (formType === 'editar_insumo') {
        const newPrice = parseFloat(formData.unit_price || 0);
        const { error } = await supabase.from('raw_materials').update({
          name: formData.name,
          category: formData.category,
          unit: formData.unit,
          min_stock: parseFloat(formData.min_stock || 10),
          unit_price: newPrice,
          supplier_id: formData.supplier_id || null,
          expiry_date: formData.expiry_date || null
        }).eq('id', formData.id);
        if (error) throw error;

        // Registrar auditoría de modificación en Kardex
        await supabase.from('inventory_movements').insert([{
          movement_type: 'INGRESO',
          document_number: 'MOD-FICHA',
          raw_material_id: formData.id,
          lot_number: '-',
          quantity: 0,
          unit: formData.unit,
          unit_price: newPrice,
          total_price: 0,
          notes: `Modificación de ficha (${formData.name}). ${formData.notes || ''}`,
          user_email: userEmail || 'sistema'
        }]);
      }

      // 3. MOVIMIENTO DE INSUMO (INGRESO NUEVO LOTE O EGRESO FEFO)
      else if (formType === 'movimiento_insumo') {
        const qty = parseFloat(formData.quantity);
        const unitPrice = parseFloat(formData.unit_price || 0);
        const totalPrice = qty * unitPrice;
        const isEgreso = formData.movement_type === 'EGRESO';

        if (isEgreso && qty > formData.current_stock) {
          throw new Error('La cantidad a retirar supera el stock actual disponible.');
        }

        const lotCode = formData.lot_number || `LOTE-${Math.floor(100 + Math.random() * 900)}`;

        // Insertar en Kardex
        const { error: movErr } = await supabase.from('inventory_movements').insert([{
          movement_type: formData.movement_type,
          document_number: formData.document_number,
          raw_material_id: formData.raw_material_id,
          lot_number: lotCode,
          quantity: qty,
          unit: formData.unit,
          unit_price: unitPrice,
          total_price: totalPrice,
          notes: formData.notes,
          user_email: userEmail || 'sistema'
        }]);
        if (movErr) throw movErr;

        if (isEgreso) {
          // Descontar de los lotes por FEFO
          await deductLotsFEFO('raw_material_lots', 'raw_material_id', formData.raw_material_id, qty, formData.lot_number);
          const newStock = formData.current_stock - qty;
          await supabase.from('raw_materials').update({ stock: newStock }).eq('id', formData.raw_material_id);
        } else {
          // INGRESO: Crear nuevo lote diferencial y actualizar precio global al más reciente
          await supabase.from('raw_material_lots').insert([{
            raw_material_id: formData.raw_material_id,
            lot_code: lotCode,
            quantity: qty,
            unit_price: unitPrice,
            purchase_date: formData.purchase_date || new Date().toISOString().split('T')[0],
            expiry_date: formData.expiry_date || null
          }]);

          const newStock = formData.current_stock + qty;
          const updatePayload = { stock: newStock };
          if (unitPrice > 0) updatePayload.unit_price = unitPrice; // Actualiza al precio más actual
          if (formData.expiry_date) updatePayload.expiry_date = formData.expiry_date;

          await supabase.from('raw_materials').update(updatePayload).eq('id', formData.raw_material_id);
        }
      }

      // 4. CREAR PRODUCTO TERMINADO
      else if (formType === 'producto') {
        const initialStock = parseFloat(formData.stock || 0);
        const price = parseFloat(formData.price || 0);

        const { data: newProd, error: prodErr } = await supabase.from('finished_products').insert([{
          name: formData.name,
          description: formData.description,
          stock: initialStock,
          unit: formData.unit,
          min_stock: parseFloat(formData.min_stock || 10),
          price: price,
          expiry_date: formData.expiry_date || null
        }]).select().single();

        if (prodErr) throw prodErr;

        if (newProd && initialStock > 0) {
          const lotCode = formData.lot_number || 'LPROD-001';
          await supabase.from('finished_product_lots').insert([{
            finished_product_id: newProd.id,
            lot_code: lotCode,
            quantity: initialStock,
            unit_price: price,
            expiry_date: formData.expiry_date || null,
            status: 'Disponible'
          }]);

          await supabase.from('finished_products_movements').insert([{
            movement_type: 'INGRESO_PRODUCCION',
            finished_product_id: newProd.id,
            lot_number: lotCode,
            quantity: initialStock,
            unit: formData.unit,
            unit_price: price,
            total_price: initialStock * price,
            destination: 'Inventario Inicial',
            status: 'Disponible',
            notes: formData.notes || 'Registro inicial',
            user_email: userEmail || 'sistema'
          }]);
        }
      }

      // 5. EDITAR PRODUCTO TERMINADO
      else if (formType === 'editar_producto') {
        const newPrice = parseFloat(formData.price || 0);
        const { error } = await supabase.from('finished_products').update({
          name: formData.name,
          description: formData.description,
          unit: formData.unit,
          min_stock: parseFloat(formData.min_stock || 10),
          price: newPrice,
          expiry_date: formData.expiry_date || null
        }).eq('id', formData.id);
        if (error) throw error;

        await supabase.from('finished_products_movements').insert([{
          movement_type: 'AJUSTE',
          finished_product_id: formData.id,
          lot_number: '-',
          quantity: 0,
          unit: formData.unit,
          unit_price: newPrice,
          total_price: 0,
          destination: 'Actualización Ficha',
          status: 'Disponible',
          notes: `Modificación de producto (${formData.name}). ${formData.notes || ''}`,
          user_email: userEmail || 'sistema'
        }]);
      }

      // 6. MOVIMIENTO DE PRODUCTO TERMINADO (INGRESO PRODUCCIÓN O SALIDA VENTA)
      else if (formType === 'movimiento_producto') {
        const qty = parseFloat(formData.quantity);
        const unitPrice = parseFloat(formData.unit_price || 0);
        const totalPrice = qty * unitPrice;
        const isIngreso = formData.movement_type === 'INGRESO_PRODUCCION';

        if (!isIngreso && qty > formData.current_stock) {
          throw new Error('La cantidad excede el stock disponible del producto.');
        }

        const lotCode = formData.lot_number || `LPROD-${Math.floor(100 + Math.random() * 900)}`;

        await supabase.from('finished_products_movements').insert([{
          movement_type: formData.movement_type,
          finished_product_id: formData.finished_product_id,
          lot_number: lotCode,
          quantity: qty,
          unit: formData.unit,
          unit_price: unitPrice,
          total_price: totalPrice,
          destination: isIngreso ? 'Almacén Central' : formData.destination,
          status: isIngreso ? 'Disponible' : formData.status,
          notes: formData.notes,
          user_email: userEmail || 'sistema'
        }]);

        if (isIngreso) {
          await supabase.from('finished_product_lots').insert([{
            finished_product_id: formData.finished_product_id,
            lot_code: lotCode,
            quantity: qty,
            unit_price: unitPrice,
            expiry_date: formData.expiry_date || null,
            status: 'Disponible'
          }]);

          const newStock = formData.current_stock + qty;
          const updatePayload = { stock: newStock };
          if (unitPrice > 0) updatePayload.price = unitPrice;
          await supabase.from('finished_products').update(updatePayload).eq('id', formData.finished_product_id);
        } else {
          await deductLotsFEFO('finished_product_lots', 'finished_product_id', formData.finished_product_id, qty, formData.lot_number);
          const newStock = formData.current_stock - qty;
          await supabase.from('finished_products').update({ stock: newStock }).eq('id', formData.finished_product_id);
        }
      }

      // 7. PROVEEDORES
      else if (formType === 'proveedor') {
        const { error } = await supabase.from('suppliers').insert([formData]);
        if (error) throw error;
      } else if (formType === 'editar_proveedor') {
        const { error } = await supabase.from('suppliers').update(formData).eq('id', formData.id);
        if (error) throw error;
      }

      setSuccessMsg('Operación registrada y auditada correctamente.');
      setShowModal(false);
      fetchSubViewData();
    } catch (err) {
      console.error('Error al guardar:', err.message);
      setErrorMsg(err.message || 'No se pudo completar el registro.');
    }
  };

  // Eliminaciones con confirmación y trazabilidad
  const handleDeleteRawMaterial = async (item) => {
    if (!window.confirm(`¿Eliminar "${item.name}" y todos sus lotes? Esta acción quedará auditada.`)) return;
    try {
      const { error } = await supabase.from('raw_materials').delete().eq('id', item.id);
      if (error) throw error;
      setSuccessMsg(`Insumo "${item.name}" eliminado por ${userEmail}.`);
      fetchSubViewData();
    } catch (err) {
      setErrorMsg('No se pudo eliminar el insumo.');
    }
  };

  const handleDeleteProduct = async (prod) => {
    if (!window.confirm(`¿Eliminar el producto "${prod.name}"? Esta acción quedará auditada.`)) return;
    try {
      const { error } = await supabase.from('finished_products').delete().eq('id', prod.id);
      if (error) throw error;
      setSuccessMsg(`Producto "${prod.name}" eliminado por ${userEmail}.`);
      fetchSubViewData();
    } catch (err) {
      setErrorMsg('No se pudo eliminar el producto.');
    }
  };

  const handleDeleteSupplier = async (prov) => {
    if (!window.confirm(`¿Eliminar al proveedor "${prov.business_name || prov.name}"?`)) return;
    try {
      const { error } = await supabase.from('suppliers').delete().eq('id', prov.id);
      if (error) throw error;
      setSuccessMsg(`Proveedor eliminado por ${userEmail}.`);
      fetchSubViewData();
    } catch (err) {
      setErrorMsg('No se pudo eliminar el proveedor.');
    }
  };

  // CSV Handlers
  const handleFileUpload = (e, type) => {
    const file = e.target.files[0];
    if (!file) return;

    setCsvTargetType(type);
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target.result;
      const lines = text.split('\n').filter(l => l.trim() !== '');
      if (lines.length < 2) {
        alert('El archivo CSV está vacío o no tiene el formato correcto.');
        return;
      }

      const headers = lines[0].split(',').map(h => h.trim());
      const parsedRows = [];

      for (let i = 1; i < lines.length; i++) {
        const currentLine = lines[i].split(',').map(val => val.trim());
        const rowObj = {};
        headers.forEach((header, index) => {
          rowObj[header] = currentLine[index] || '';
        });
        parsedRows.push(rowObj);
      }

      setCsvPreviewData(parsedRows);
      setShowCsvModal(true);
    };
    reader.readAsText(file);
    e.target.value = null;
  };

  const confirmCsvImport = async () => {
    if (isImportingCsv) return;
    try {
      setIsImportingCsv(true);
      setErrorMsg(null);
      setSuccessMsg(null);

      if (csvTargetType === 'insumos') {
        const { data: existingList } = await supabase
          .from('raw_materials')
          .select('id, name, stock, unit, unit_price');

        for (const row of csvPreviewData) {
          const cleanName = (row.name || 'Sin nombre').trim();
          const qty = parseFloat(row.stock || 0);
          const price = parseFloat(row.unit_price || 0);
          const lotCode = (row.lot_number || `LOTE-CSV-${Math.floor(100 + Math.random() * 900)}`).trim();

          const existing = (existingList || []).find(
            (item) => item.name.trim().toLowerCase() === cleanName.toLowerCase()
          );

          let targetId = existing?.id;

          if (existing) {
            const updatedStock = parseFloat(existing.stock || 0) + qty;
            const updatePayload = { stock: updatedStock };
            if (price > 0) updatePayload.unit_price = price;
            if (row.expiry_date) updatePayload.expiry_date = row.expiry_date;

            await supabase.from('raw_materials').update(updatePayload).eq('id', existing.id);
            existing.stock = updatedStock;
          } else {
            const { data: inserted } = await supabase.from('raw_materials').insert([{
              name: cleanName,
              category: row.category || 'materia prima',
              stock: qty,
              unit: row.unit || 'unidades',
              min_stock: parseFloat(row.min_stock || 10),
              unit_price: price,
              purchase_date: row.purchase_date || null,
              expiry_date: row.expiry_date || null
            }]).select().single();

            targetId = inserted?.id;
            if (inserted && existingList) existingList.push(inserted);
          }

          if (targetId && qty > 0) {
            await supabase.from('raw_material_lots').insert([{
              raw_material_id: targetId,
              lot_code: lotCode,
              quantity: qty,
              unit_price: price,
              purchase_date: row.purchase_date || new Date().toISOString().split('T')[0],
              expiry_date: row.expiry_date || null
            }]);

            await supabase.from('inventory_movements').insert([{
              movement_type: 'INGRESO',
              document_number: 'CSV-IMPORT',
              raw_material_id: targetId,
              lot_number: lotCode,
              quantity: qty,
              unit: existing?.unit || row.unit || 'unidades',
              unit_price: price,
              total_price: qty * price,
              notes: existing ? 'Ingreso de lote adicional vía CSV' : 'Alta inicial vía CSV',
              user_email: userEmail || 'sistema'
            }]);
          }
        }
      } else if (csvTargetType === 'productos') {
        const { data: existingProds } = await supabase
          .from('finished_products')
          .select('id, name, stock, unit, price');

        for (const row of csvPreviewData) {
          const cleanName = (row.name || 'Producto').trim();
          const qty = parseFloat(row.stock || 0);
          const price = parseFloat(row.price || 0);
          const lotCode = (row.lot_number || `LPROD-CSV-${Math.floor(100 + Math.random() * 900)}`).trim();

          const existing = (existingProds || []).find(
            (p) => p.name.trim().toLowerCase() === cleanName.toLowerCase()
          );

          let targetId = existing?.id;

          if (existing) {
            const updatedStock = parseFloat(existing.stock || 0) + qty;
            const updatePayload = { stock: updatedStock };
            if (price > 0) updatePayload.price = price;
            if (row.expiry_date) updatePayload.expiry_date = row.expiry_date;

            await supabase.from('finished_products').update(updatePayload).eq('id', existing.id);
            existing.stock = updatedStock;
          } else {
            const { data: inserted } = await supabase.from('finished_products').insert([{
              name: cleanName,
              description: row.description || '',
              stock: qty,
              unit: row.unit || 'unidades',
              price: price,
              expiry_date: row.expiry_date || null
            }]).select().single();

            targetId = inserted?.id;
            if (inserted && existingProds) existingProds.push(inserted);
          }

          if (targetId && qty > 0) {
            await supabase.from('finished_product_lots').insert([{
              finished_product_id: targetId,
              lot_code: lotCode,
              quantity: qty,
              unit_price: price,
              expiry_date: row.expiry_date || null,
              status: 'Disponible'
            }]);

            await supabase.from('finished_products_movements').insert([{
              movement_type: 'INGRESO_PRODUCCION',
              finished_product_id: targetId,
              lot_number: lotCode,
              quantity: qty,
              unit: existing?.unit || row.unit || 'unidades',
              unit_price: price,
              total_price: qty * price,
              destination: 'Importación CSV',
              status: 'Disponible',
              notes: existing ? 'Ingreso de lote adicional vía CSV' : 'Alta inicial vía CSV',
              user_email: userEmail || 'sistema'
            }]);
          }
        }
      } else if (csvTargetType === 'proveedores') {
        const { data: existingSup } = await supabase
          .from('suppliers')
          .select('id, code, name, business_name');

        for (const row of csvPreviewData) {
          const cleanCode = (row.code || '').trim();
          const cleanBusiness = (row.business_name || row.name || 'Empresa S.R.L.').trim();

          const existing = (existingSup || []).find(
            (s) =>
              (cleanCode && (s.code || '').trim().toLowerCase() === cleanCode.toLowerCase()) ||
              (s.business_name || s.name || '').trim().toLowerCase() === cleanBusiness.toLowerCase()
          );

          const payload = {
            code: cleanCode || existing?.code || 'PROV-00',
            name: (row.name || cleanBusiness).trim(),
            business_name: cleanBusiness,
            provider_type: row.provider_type || 'Insumos',
            city: row.city || 'Cochabamba',
            phone: row.phone || '',
            email: row.email || '',
            contact_person: row.contact_person || '',
            rating: row.rating || 'Bueno',
            senasag_status: row.senasag_status || 'Vigente'
          };

          if (existing) {
            await supabase.from('suppliers').update(payload).eq('id', existing.id);
          } else {
            const { data: inserted } = await supabase.from('suppliers').insert([payload]).select().single();
            if (inserted && existingSup) existingSup.push(inserted);
          }
        }
      }

      await logSystemAudit({
        userEmail: userEmail || 'sistema',
        role: 'ALMACEN',
        module: 'ALMACEN_CSV',
        action: 'IMPORTAR_CSV',
        summary: `Importó CSV (${csvTargetType}) con ${csvPreviewData.length} fila(s)`,
        metadata: { target: csvTargetType, rowsCount: csvPreviewData.length }
      });




      setSuccessMsg('¡Importación masiva consolidada con éxito (sin duplicados)!');
      setShowCsvModal(false);
      setCsvPreviewData([]);
      fetchSubViewData();
    } catch (err) {
      console.error('Error importando CSV:', err);
      setErrorMsg('Ocurrió un error al procesar la importación masiva.');
    } finally {
      setIsImportingCsv(false);
    }
  };

  const downloadSampleCsv = (type) => {
    let csvContent = "data:text/csv;charset=utf-8,";
    if (type === 'insumos') {
      csvContent += "name,category,stock,unit,min_stock,unit_price,lot_number,purchase_date,expiry_date\n";
      csvContent += "Leche Cruda,materia prima,100,litros,20,3.80,LOTE-001,2026-11-10,2026-11-18\n";
    } else if (type === 'productos') {
      csvContent += "name,description,stock,unit,price,lot_number,expiry_date\n";
      csvContent += "Queso Fresco,Presentación 500g,50,unidades,35.00,LPROD-01,2026-12-01\n";
    } else if (type === 'proveedores') {
      csvContent += "code,name,business_name,provider_type,city,phone,email,contact_person,rating,senasag_status\n";
      csvContent += "PROV-01,Ganaderos del Sur,Ganaderos del Sur S.R.L.,Leche,Cochabamba,4422111,sur@email.com,Juan Perez,Excelente,Vigente\n";
    }

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `plantilla_${type}_appacream.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="bg-white rounded-lg shadow border border-gray-200 p-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4 border-b border-gray-200 pb-4">
        <div>
          <h2 className="text-xl font-bold text-gray-800">Almacén APPACREAM</h2>
          <p className="text-sm text-gray-500">Gestión por lotes (FEFO), precios actualizados en Bs., Kardex y auditoría.</p>
        </div>

        <div className="flex bg-gray-100 p-1 rounded-lg space-x-1">
          <button
            onClick={() => setActiveSubView('insumos')}
            className={`flex items-center space-x-2 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
              activeSubView === 'insumos' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Boxes className="w-4 h-4" />
            <span>Insumos y Materia Prima</span>
          </button>

          <button
            onClick={() => setActiveSubView('productos')}
            className={`flex items-center space-x-2 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
              activeSubView === 'productos' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <PackageCheck className="w-4 h-4" />
            <span>Productos Terminados</span>
          </button>

          <button
            onClick={() => setActiveSubView('proveedores')}
            className={`flex items-center space-x-2 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
              activeSubView === 'proveedores' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Contact2 className="w-4 h-4" />
            <span>Proveedores</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="mb-4 p-3 bg-red-100 text-red-700 rounded text-sm flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="mb-4 p-3 bg-green-100 text-green-700 rounded text-sm flex items-center space-x-2">
          <CheckCircle className="w-4 h-4 flex-shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Buscador y Botones Superiores */}
      <div className="flex flex-col md:flex-row justify-between items-center mb-4 gap-4">
        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
          <input
            id="search_input"
            name="search_input"
            type="text"
            placeholder="Buscar en el listado..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-1.5 border border-gray-300 rounded text-xs focus:ring-blue-500 focus:border-blue-500"
          />
        </div>

        <div className="flex items-center space-x-2 flex-wrap">
          <button
            onClick={() => downloadSampleCsv(activeSubView)}
            className="flex items-center space-x-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold px-3 py-2 rounded transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Plantilla CSV</span>
          </button>

          <label className="flex items-center space-x-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3 py-2 rounded transition cursor-pointer shadow-sm">
            <Upload className="w-3.5 h-3.5" />
            <span>Importar CSV</span>
            <input
              type="file"
              accept=".csv"
              className="hidden"
              onChange={(e) => handleFileUpload(e, activeSubView)}
            />
          </label>

          {activeSubView === 'insumos' && (
            <button
              onClick={() => openCreateModal('insumo')}
              className="flex items-center space-x-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-4 py-2 rounded transition cursor-pointer shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Nuevo Insumo</span>
            </button>
          )}
          {activeSubView === 'productos' && (
            <button
              onClick={() => openCreateModal('producto')}
              className="flex items-center space-x-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-4 py-2 rounded transition cursor-pointer shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Nuevo Producto</span>
            </button>
          )}
          {activeSubView === 'proveedores' && (
            <button
              onClick={() => openCreateModal('proveedor')}
              className="flex items-center space-x-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-4 py-2 rounded transition cursor-pointer shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Registrar Proveedor</span>
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center items-center py-12 text-gray-500 space-x-2">
          <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-600"></div>
          <span>Cargando almacén...</span>
        </div>
      ) : (
        <div className="space-y-8">
          {/* ========================================================= */}
          {/* VISTA 1: INSUMOS Y MATERIA PRIMA (CON SUB-LOTES FEFO)     */}
          {/* ========================================================= */}
          {activeSubView === 'insumos' && (
            <>
              <div>
                <h3 className="text-sm font-bold text-gray-700 mb-2 flex items-center space-x-2">
                  <Boxes className="w-4 h-4 text-blue-600" />
                  <span>Inventario Consolidado y Sub-Lotes (Orden FEFO: Primero en caducar, primero en salir)</span>
                </h3>
                <div className="overflow-x-auto border border-gray-200 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-600 uppercase">
                        <th className="py-2.5 px-3">Insumo / Material</th>
                        <th className="py-2.5 px-3 text-center">Stock Total</th>
                        <th className="py-2.5 px-3 text-center">Mínimo</th>
                        <th className="py-2.5 px-3 text-right">Precio Actual</th>
                        <th className="py-2.5 px-3">Próx. Caducidad</th>
                        <th className="py-2.5 px-3">Proveedor</th>
                        <th className="py-2.5 px-3 text-center">Lotes Activos</th>
                        <th className="py-2.5 px-3 text-center">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200 text-xs">
                      {insumos
                        .filter(i => i.name.toLowerCase().includes(searchTerm.toLowerCase()))
                        .map((item) => {
                          const isLowStock = item.stock <= item.min_stock;
                          const itemLots = insumoLots.filter(l => l.raw_material_id === item.id);
                          const nextExpiry = itemLots.length > 0 ? itemLots[0].expiry_date : item.expiry_date;
                          const isExpanded = !!expandedItems[item.id];

                          return (
                            <React.Fragment key={item.id}>
                              <tr className={`hover:bg-gray-50 ${isLowStock ? 'bg-red-50/40' : ''}`}>
                                <td className="py-2.5 px-3 font-bold text-gray-800">
                                  {item.name}
                                  <span className="block text-[10px] font-normal text-gray-400 capitalize">{item.category}</span>
                                  {isLowStock && (
                                    <span className="mt-1 inline-flex items-center text-[10px] font-bold bg-red-100 text-red-800 px-1.5 py-0.5 rounded">
                                      ⚠️ Stock Bajo Mínimo
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-center font-bold text-blue-700">
                                  {item.stock} <span className="font-normal text-gray-500">{item.unit}</span>
                                </td>
                                <td className="py-2.5 px-3 text-center text-gray-500 font-semibold">
                                  {item.min_stock}
                                </td>
                                <td className="py-2.5 px-3 text-right font-semibold text-gray-800">
                                  Bs. {Number(item.unit_price || 0).toFixed(2)}
                                </td>
                                <td className="py-2.5 px-3 font-semibold text-amber-700">
                                  {nextExpiry || 'N/A'}
                                </td>
                                <td className="py-2.5 px-3 text-gray-600">{item.suppliers?.business_name || item.suppliers?.name || 'S/A'}</td>
                                <td className="py-2.5 px-3 text-center">
                                  <button
                                    onClick={() => toggleExpand(item.id)}
                                    className="inline-flex items-center space-x-1 bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-1 rounded text-[11px] font-semibold cursor-pointer"
                                  >
                                    <Layers className="w-3 h-3" />
                                    <span>{itemLots.length} Lote(s)</span>
                                    {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                                  </button>
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  <div className="flex justify-center items-center space-x-1">
                                    <button
                                      onClick={() => openCreateModal('movimiento_insumo', item)}
                                      className="bg-amber-50 hover:bg-amber-100 text-amber-700 font-semibold px-2 py-1 rounded text-[11px] border border-amber-200 cursor-pointer"
                                      title="Registrar Ingreso o Salida"
                                    >
                                      Mov.
                                    </button>
                                    <button
                                      onClick={() => openCreateModal('editar_insumo', item)}
                                      className="p-1 text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                                      title="Editar Insumo"
                                    >
                                      <Edit className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      onClick={() => handleDeleteRawMaterial(item)}
                                      className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                                      title="Eliminar Insumo"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>

                              {/* Desglose de Sub-lotes FEFO */}
                              {isExpanded && (
                                <tr className="bg-slate-50/80">
                                  <td colSpan="8" className="p-3 pl-8">
                                    <div className="border-l-2 border-blue-400 pl-3">
                                      <p className="text-[11px] font-bold text-slate-700 mb-1.5">
                                        Desglose de Partidas Activas (Prioridad de salida FEFO):
                                      </p>
                                      {itemLots.length === 0 ? (
                                        <p className="text-xs text-gray-400">No hay lotes activos registrados con saldo mayor a 0.</p>
                                      ) : (
                                        <table className="w-full text-left text-[11px] bg-white border rounded">
                                          <thead>
                                            <tr className="bg-slate-100 text-slate-600 border-b">
                                              <th className="py-1 px-2">Prioridad</th>
                                              <th className="py-1 px-2">Identificador Lote</th>
                                              <th className="py-1 px-2 text-right">Saldo Lote</th>
                                              <th className="py-1 px-2 text-right">Costo Compra (Bs.)</th>
                                              <th className="py-1 px-2">Fecha Ingreso</th>
                                              <th className="py-1 px-2">Fecha Caducidad</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y">
                                            {itemLots.map((lot, idx) => (
                                              <tr key={lot.id}>
                                                <td className="py-1 px-2 font-bold text-blue-600">
                                                  {idx === 0 ? '1° (Sale primero)' : `${idx + 1}°`}
                                                </td>
                                                <td className="py-1 px-2 font-mono font-bold">{lot.lot_code}</td>
                                                <td className="py-1 px-2 text-right font-bold">{lot.quantity} {item.unit}</td>
                                                <td className="py-1 px-2 text-right">Bs. {Number(lot.unit_price).toFixed(2)}</td>
                                                <td className="py-1 px-2 text-gray-500">{lot.purchase_date || '-'}</td>
                                                <td className="py-1 px-2 font-semibold text-red-700">{lot.expiry_date || 'Sin fecha'}</td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Historial Kardex Insumos con Notas */}
              <div>
                <h3 className="text-sm font-bold text-gray-700 mb-2 flex items-center space-x-2">
                  <History className="w-4 h-4 text-slate-600" />
                  <span>Historial de Movimientos / Kardex (Insumos y Auditoría)</span>
                </h3>
                <div className="overflow-x-auto border border-gray-200 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-800 text-white text-xs font-semibold uppercase">
                        <th className="py-2 px-3">N°</th>
                        <th className="py-2 px-3">Fecha y Hora</th>
                        <th className="py-2 px-3">Tipo</th>
                        <th className="py-2 px-3">N° Doc.</th>
                        <th className="py-2 px-3">Insumo</th>
                        <th className="py-2 px-3">Lote</th>
                        <th className="py-2 px-3 text-right">Cantidad</th>
                        <th className="py-2 px-3 text-right">P. Unit.</th>
                        <th className="py-2 px-3 text-right">Total (Bs.)</th>
                        <th className="py-2 px-3">Notas / Observaciones</th>
                        <th className="py-2 px-3">Usuario</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200 text-xs">
                      {insumosMovements.length === 0 ? (
                        <tr><td colSpan="11" className="text-center py-4 text-gray-400">Sin movimientos registrados.</td></tr>
                      ) : (
                        insumosMovements.map((m) => (
                          <tr key={m.id} className="hover:bg-gray-50">
                            <td className="py-2 px-3 font-mono font-bold">#{m.movement_number}</td>
                            <td className="py-2 px-3 text-gray-500 text-[11px]">{new Date(m.created_at).toLocaleString()}</td>
                            <td className="py-2 px-3">
                              <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                                m.movement_type === 'INGRESO' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                              }`}>
                                {m.movement_type}
                              </span>
                            </td>
                            <td className="py-2 px-3 font-semibold">{m.document_number || '-'}</td>
                            <td className="py-2 px-3 font-medium text-gray-800">{m.raw_materials?.name || 'Eliminado'}</td>
                            <td className="py-2 px-3 font-mono text-gray-600">{m.lot_number || '-'}</td>
                            <td className="py-2 px-3 text-right font-bold">{m.quantity} {m.unit}</td>
                            <td className="py-2 px-3 text-right">Bs. {Number(m.unit_price).toFixed(2)}</td>
                            <td className="py-2 px-3 text-right font-bold">Bs. {Number(m.total_price).toFixed(2)}</td>
                            <td className="py-2 px-3 text-gray-600 italic max-w-xs truncate" title={m.notes}>{m.notes || '-'}</td>
                            <td className="py-2 px-3 text-gray-500 text-[11px]">{m.user_email}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* ========================================================= */}
          {/* VISTA 2: PRODUCTOS TERMINADOS (CON LOTES Y ACCIONES)      */}
          {/* ========================================================= */}
          {activeSubView === 'productos' && (
            <>
              <div>
                <h3 className="text-sm font-bold text-gray-700 mb-2">Inventario de Productos Terminados (Lotes FEFO)</h3>
                <div className="overflow-x-auto border border-gray-200 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-600 uppercase">
                        <th className="py-2.5 px-3">Producto Lácteo</th>
                        <th className="py-2.5 px-3 text-center">Stock Total</th>
                        <th className="py-2.5 px-3 text-right">Precio Unitario</th>
                        <th className="py-2.5 px-3">Próx. Vencimiento</th>
                        <th className="py-2.5 px-3 text-center">Lotes Activos</th>
                        <th className="py-2.5 px-3 text-center">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200 text-xs">
                      {productos
                        .filter(p => p.name.toLowerCase().includes(searchTerm.toLowerCase()))
                        .map((prod) => {
                          const pLots = productLots.filter(l => l.finished_product_id === prod.id);
                          const nextExp = pLots.length > 0 ? pLots[0].expiry_date : prod.expiry_date;
                          const isExpanded = !!expandedItems[prod.id];

                          return (
                            <React.Fragment key={prod.id}>
                              <tr className="hover:bg-gray-50">
                                <td className="py-2.5 px-3 font-bold text-gray-800">
                                  {prod.name}
                                  <span className="block text-[10px] font-normal text-gray-500">{prod.description || '-'}</span>
                                </td>
                                <td className="py-2.5 px-3 text-center font-bold text-green-700">
                                  {prod.stock} <span className="font-normal text-gray-500">{prod.unit}</span>
                                </td>
                                <td className="py-2.5 px-3 text-right font-semibold text-gray-800">
                                  Bs. {Number(prod.price).toFixed(2)}
                                </td>
                                <td className="py-2.5 px-3 font-semibold text-amber-700">
                                  {nextExp || 'N/A'}
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  <button
                                    onClick={() => toggleExpand(prod.id)}
                                    className="inline-flex items-center space-x-1 bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-1 rounded text-[11px] font-semibold cursor-pointer"
                                  >
                                    <Layers className="w-3 h-3" />
                                    <span>{pLots.length} Lote(s)</span>
                                    {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                                  </button>
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  <div className="flex justify-center items-center space-x-1">
                                    <button
                                      onClick={() => openCreateModal('movimiento_producto', prod)}
                                      className="bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold px-2 py-1 rounded text-[11px] border border-blue-200 cursor-pointer"
                                    >
                                      Ingreso / Salida
                                    </button>
                                    <button
                                      onClick={() => openCreateModal('editar_producto', prod)}
                                      className="p-1 text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                                      title="Editar Producto"
                                    >
                                      <Edit className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      onClick={() => handleDeleteProduct(prod)}
                                      className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                                      title="Eliminar Producto"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>

                              {isExpanded && (
                                <tr className="bg-slate-50/80">
                                  <td colSpan="6" className="p-3 pl-8">
                                    <div className="border-l-2 border-green-500 pl-3">
                                      <p className="text-[11px] font-bold text-slate-700 mb-1.5">Lotes Disponibles (Orden FEFO):</p>
                                      {pLots.length === 0 ? (
                                        <p className="text-xs text-gray-400">Sin lotes activos.</p>
                                      ) : (
                                        <table className="w-full text-left text-[11px] bg-white border rounded">
                                          <thead>
                                            <tr className="bg-slate-100 text-slate-600 border-b">
                                              <th className="py-1 px-2">Prioridad</th>
                                              <th className="py-1 px-2">Lote</th>
                                              <th className="py-1 px-2 text-right">Cantidad</th>
                                              <th className="py-1 px-2 text-right">Precio Unit. (Bs.)</th>
                                              <th className="py-1 px-2">Fecha Caducidad</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y">
                                            {pLots.map((lot, idx) => (
                                              <tr key={lot.id}>
                                                <td className="py-1 px-2 font-bold text-green-700">{idx === 0 ? '1° (Sale primero)' : `${idx + 1}°`}</td>
                                                <td className="py-1 px-2 font-mono font-bold">{lot.lot_code}</td>
                                                <td className="py-1 px-2 text-right font-bold">{lot.quantity} {prod.unit}</td>
                                                <td className="py-1 px-2 text-right">Bs. {Number(lot.unit_price).toFixed(2)}</td>
                                                <td className="py-1 px-2 font-semibold text-red-700">{lot.expiry_date || 'Sin fecha'}</td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Historial Kardex Productos */}
              <div>
                <h3 className="text-sm font-bold text-gray-700 mb-2 flex items-center space-x-2">
                  <History className="w-4 h-4 text-slate-600" />
                  <span>Historial de Movimientos de Productos Terminados</span>
                </h3>
                <div className="overflow-x-auto border border-gray-200 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-800 text-white text-xs font-semibold uppercase">
                        <th className="py-2 px-3">N°</th>
                        <th className="py-2 px-3">Fecha y Hora</th>
                        <th className="py-2 px-3">Producto</th>
                        <th className="py-2 px-3">Lote</th>
                        <th className="py-2 px-3">Tipo</th>
                        <th className="py-2 px-3 text-right">Cantidad</th>
                        <th className="py-2 px-3 text-right">Total (Bs.)</th>
                        <th className="py-2 px-3">Destino / Estado</th>
                        <th className="py-2 px-3">Notas</th>
                        <th className="py-2 px-3">Usuario</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200 text-xs">
                      {productsMovements.length === 0 ? (
                        <tr><td colSpan="10" className="text-center py-4 text-gray-400">Sin historial registrado.</td></tr>
                      ) : (
                        productsMovements.map((m) => (
                          <tr key={m.id} className="hover:bg-gray-50">
                            <td className="py-2 px-3 font-mono font-bold">#{m.movement_number}</td>
                            <td className="py-2 px-3 text-gray-500 text-[11px]">{new Date(m.created_at).toLocaleString()}</td>
                            <td className="py-2 px-3 font-bold">{m.finished_products?.name || 'Eliminado'}</td>
                            <td className="py-2 px-3 font-mono">{m.lot_number || '-'}</td>
                            <td className="py-2 px-3 uppercase text-[10px] font-bold">{m.movement_type}</td>
                            <td className="py-2 px-3 text-right font-bold">{m.quantity} {m.unit}</td>
                            <td className="py-2 px-3 text-right font-bold">Bs. {Number(m.total_price).toFixed(2)}</td>
                            <td className="py-2 px-3 text-gray-600">
                              {m.destination || '-'} <span className="ml-1 bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded text-[10px] font-bold">{m.status}</span>
                            </td>
                            <td className="py-2 px-3 text-gray-600 italic max-w-xs truncate" title={m.notes}>{m.notes || '-'}</td>
                            <td className="py-2 px-3 text-gray-500 text-[11px]">{m.user_email}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* ========================================================= */}
          {/* VISTA 3: PROVEEDORES                                      */}
          {/* ========================================================= */}
          {activeSubView === 'proveedores' && (
            <div className="overflow-x-auto border border-gray-200 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-600 uppercase">
                    <th className="py-2.5 px-3">Código</th>
                    <th className="py-2.5 px-3">Razón Social</th>
                    <th className="py-2.5 px-3">Tipo</th>
                    <th className="py-2.5 px-3">Ciudad</th>
                    <th className="py-2.5 px-3">Teléfono</th>
                    <th className="py-2.5 px-3">Email</th>
                    <th className="py-2.5 px-3">Contacto</th>
                    <th className="py-2.5 px-3">Calificación</th>
                    <th className="py-2.5 px-3">SENASAG</th>
                    <th className="py-2.5 px-3 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 text-xs">
                  {proveedores
                    .filter(p => (p.business_name || p.name).toLowerCase().includes(searchTerm.toLowerCase()))
                    .map((prov) => (
                      <tr key={prov.id} className="hover:bg-gray-50">
                        <td className="py-2.5 px-3 font-mono font-bold text-blue-700">{prov.code || 'PROV-00'}</td>
                        <td className="py-2.5 px-3 font-bold text-gray-800">{prov.business_name || prov.name}</td>
                        <td className="py-2.5 px-3 text-gray-600">{prov.provider_type}</td>
                        <td className="py-2.5 px-3 text-gray-600">{prov.city}</td>
                        <td className="py-2.5 px-3 text-gray-600">{prov.phone || '-'}</td>
                        <td className="py-2.5 px-3 text-gray-500">{prov.email || '-'}</td>
                        <td className="py-2.5 px-3 text-gray-600">{prov.contact_person || '-'}</td>
                        <td className="py-2.5 px-3 font-semibold text-amber-600">{prov.rating}</td>
                        <td className="py-2.5 px-3">
                          <span className="bg-green-100 text-green-800 px-2 py-0.5 rounded font-bold text-[10px]">
                            {prov.senasag_status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <div className="flex justify-center items-center space-x-1">
                            <button
                              onClick={() => openCreateModal('editar_proveedor', prov)}
                              className="p-1 text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                              title="Editar"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteSupplier(prov)}
                              className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                              title="Eliminar"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL DINÁMICO DE FORMULARIOS                             */}
      {/* ========================================================= */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex justify-center items-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-lg p-6 relative max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-bold text-gray-800 mb-4 capitalize">
              {formType === 'movimiento_insumo' ? `Movimiento de Insumo: ${formData.raw_material_name}` : 
               formType === 'movimiento_producto' ? `Movimiento de Producto: ${formData.finished_product_name}` : 
               `Formulario: ${formType.replace('_', ' ')}`}
            </h3>

            <form onSubmit={handleSaveItem} className="space-y-3 text-xs">
              {/* MODAL MOVIMIENTO INSUMO */}
              {formType === 'movimiento_insumo' && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold mb-1">Tipo Movimiento</label>
                      <select
                        id="movement_type"
                        name="movement_type"
                        value={formData.movement_type}
                        onChange={(e) => setFormData({ ...formData, movement_type: e.target.value })}
                        className="w-full border rounded p-2 bg-white font-semibold"
                      >
                        <option value="EGRESO">EGRESO (Salida FEFO)</option>
                        <option value="INGRESO">INGRESO (Nuevo Lote / Compra)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">N° Documento / OP</label>
                      <input
                        id="document_number"
                        name="document_number"
                        type="text"
                        required
                        value={formData.document_number}
                        onChange={(e) => setFormData({ ...formData, document_number: e.target.value })}
                        className="w-full border rounded p-2"
                        placeholder="OP-0002"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold mb-1">
                        {formData.movement_type === 'EGRESO' ? 'Lote a Descontar (Sugerido FEFO)' : 'Identificador Nuevo Lote'}
                      </label>
                      {formData.movement_type === 'EGRESO' && formData.available_lots?.length > 0 ? (
                        <select
                          id="lot_number"
                          name="lot_number"
                          value={formData.lot_number}
                          onChange={(e) => setFormData({ ...formData, lot_number: e.target.value })}
                          className="w-full border rounded p-2 bg-white font-mono"
                        >
                          {formData.available_lots.map((l, i) => (
                            <option key={l.id} value={l.lot_code}>
                              {l.lot_code} (Disp: {l.quantity} - Vence: {l.expiry_date || 'N/A'}) {i === 0 ? '[FEFO 1°]' : ''}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          id="lot_number"
                          name="lot_number"
                          type="text"
                          value={formData.lot_number}
                          onChange={(e) => setFormData({ ...formData, lot_number: e.target.value })}
                          className="w-full border rounded p-2 font-mono"
                          placeholder="LOTE-2026-B"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Cantidad ({formData.unit})</label>
                      <input
                        id="quantity"
                        name="quantity"
                        type="number"
                        step="0.01"
                        required
                        value={formData.quantity}
                        onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
                        className="w-full border rounded p-2 font-bold"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold mb-1">Precio Unitario (Bs.)</label>
                      <input
                        id="unit_price"
                        name="unit_price"
                        type="number"
                        step="0.01"
                        value={formData.unit_price}
                        onChange={(e) => setFormData({ ...formData, unit_price: e.target.value })}
                        className="w-full border rounded p-2"
                        placeholder="0.00"
                      />
                    </div>
                    {formData.movement_type === 'INGRESO' && (
                      <div>
                        <label className="block font-semibold mb-1">Fecha Caducidad del Lote</label>
                        <input
                          id="mov_expiry_date"
                          name="mov_expiry_date"
                          type="date"
                          value={formData.expiry_date}
                          onChange={(e) => setFormData({ ...formData, expiry_date: e.target.value })}
                          className="w-full border rounded p-2"
                        />
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">Notas / Observaciones del Movimiento</label>
                    <textarea
                      id="mov_notes"
                      name="mov_notes"
                      rows="2"
                      value={formData.notes}
                      onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                      className="w-full border rounded p-2"
                      placeholder="Ej. Entrega para lote de yogurt frutilla o compra con ajuste de precio..."
                    />
                  </div>
                </>
              )}

              {/* MODAL MOVIMIENTO PRODUCTO TERMINADO */}
              {formType === 'movimiento_producto' && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold mb-1">Tipo de Movimiento</label>
                      <select
                        id="prod_mov_type"
                        name="prod_mov_type"
                        value={formData.movement_type}
                        onChange={(e) => setFormData({ ...formData, movement_type: e.target.value })}
                        className="w-full border rounded p-2 bg-white font-semibold"
                      >
                        <option value="SALIDA_VENTA">Salida por Venta / Despacho</option>
                        <option value="INGRESO_PRODUCCION">Ingreso de Producción (Nuevo Lote)</option>
                        <option value="AJUSTE">Ajuste / Merma</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">N° Lote</label>
                      <input
                        id="prod_lot"
                        name="prod_lot"
                        type="text"
                        required
                        value={formData.lot_number}
                        onChange={(e) => setFormData({ ...formData, lot_number: e.target.value })}
                        className="w-full border rounded p-2 font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold mb-1">Cantidad ({formData.unit})</label>
                      <input
                        id="prod_qty"
                        name="prod_qty"
                        type="number"
                        step="0.01"
                        required
                        value={formData.quantity}
                        onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
                        className="w-full border rounded p-2 font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Precio Unitario (Bs.)</label>
                      <input
                        id="prod_price"
                        name="prod_price"
                        type="number"
                        step="0.01"
                        required
                        value={formData.unit_price}
                        onChange={(e) => setFormData({ ...formData, unit_price: e.target.value })}
                        className="w-full border rounded p-2"
                      />
                    </div>
                  </div>

                  {formData.movement_type === 'INGRESO_PRODUCCION' ? (
                    <div>
                      <label className="block font-semibold mb-1">Fecha de Caducidad del Lote Producido</label>
                      <input
                        id="prod_mov_exp"
                        name="prod_mov_exp"
                        type="date"
                        value={formData.expiry_date}
                        onChange={(e) => setFormData({ ...formData, expiry_date: e.target.value })}
                        className="w-full border rounded p-2"
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-semibold mb-1">Destino</label>
                        <input
                          id="prod_dest"
                          name="prod_dest"
                          type="text"
                          required
                          value={formData.destination}
                          onChange={(e) => setFormData({ ...formData, destination: e.target.value })}
                          className="w-full border rounded p-2"
                          placeholder="Cliente / Agencia"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold mb-1">Estado</label>
                        <select
                          id="prod_status"
                          name="prod_status"
                          value={formData.status}
                          onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                          className="w-full border rounded p-2 bg-white"
                        >
                          <option value="Vendido">Vendido</option>
                          <option value="Disponible">Disponible</option>
                          <option value="Otro">Otro</option>
                        </select>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block font-semibold mb-1">Notas / Observaciones</label>
                    <textarea
                      id="prod_mov_notes"
                      name="prod_mov_notes"
                      rows="2"
                      value={formData.notes}
                      onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                      className="w-full border rounded p-2"
                      placeholder="Detalles adicionales del despacho o producción..."
                    />
                  </div>
                </>
              )}

              {/* MODAL CREAR / EDITAR INSUMO */}
              {(formType === 'insumo' || formType === 'editar_insumo') && (
                <>
                  <div>
                    <label className="block font-semibold mb-1">Nombre Insumo / Materia Prima</label>
                    <input id="insumo_name" name="insumo_name" type="text" required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className="w-full border rounded p-2" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold mb-1">Categoría</label>
                      <input id="insumo_cat" name="insumo_cat" type="text" value={formData.category} onChange={(e) => setFormData({ ...formData, category: e.target.value })} className="w-full border rounded p-2" />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Stock Mínimo (Alerta)</label>
                      <input id="insumo_min" name="insumo_min" type="number" step="0.01" required value={formData.min_stock} onChange={(e) => setFormData({ ...formData, min_stock: e.target.value })} className="w-full border rounded p-2" />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {formType === 'insumo' && (
                      <div>
                        <label className="block font-semibold mb-1">Stock Inicial</label>
                        <input id="insumo_stock" name="insumo_stock" type="number" step="0.01" required value={formData.stock} onChange={(e) => setFormData({ ...formData, stock: e.target.value })} className="w-full border rounded p-2" />
                      </div>
                    )}
                    <div>
                      <label className="block font-semibold mb-1">Unidad</label>
                      <input id="insumo_unit" name="insumo_unit" type="text" required value={formData.unit} onChange={(e) => setFormData({ ...formData, unit: e.target.value })} className="w-full border rounded p-2" />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Precio Actual (Bs.)</label>
                      <input id="insumo_price" name="insumo_price" type="number" step="0.01" required value={formData.unit_price} onChange={(e) => setFormData({ ...formData, unit_price: e.target.value })} className="w-full border rounded p-2" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold mb-1">Identificador Lote</label>
                      <input id="insumo_lot" name="insumo_lot" type="text" value={formData.lot_number || ''} onChange={(e) => setFormData({ ...formData, lot_number: e.target.value })} className="w-full border rounded p-2 font-mono" />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Fecha Caducidad</label>
                      <input id="insumo_edate" name="insumo_edate" type="date" value={formData.expiry_date || ''} onChange={(e) => setFormData({ ...formData, expiry_date: e.target.value })} className="w-full border rounded p-2" />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Proveedor Predeterminado</label>
                    <select
                      id="supplier_id"
                      name="supplier_id"
                      value={formData.supplier_id || ''}
                      onChange={(e) => setFormData({ ...formData, supplier_id: e.target.value })}
                      className="w-full border rounded p-2 bg-white"
                    >
                      <option value="">Sin proveedor asignado</option>
                      {proveedores.map(p => (
                        <option key={p.id} value={p.id}>{p.business_name || p.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Notas de Registro / Auditoría</label>
                    <input id="insumo_notes" name="insumo_notes" type="text" value={formData.notes || ''} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} className="w-full border rounded p-2" placeholder="Motivo del alta o modificación..." />
                  </div>
                </>
              )}

              {/* MODAL CREAR / EDITAR PRODUCTO TERMINADO */}
              {(formType === 'producto' || formType === 'editar_producto') && (
                <>
                  <div>
                    <label className="block font-semibold mb-1">Nombre Producto Lácteo</label>
                    <input id="prod_name" name="prod_name" type="text" required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className="w-full border rounded p-2" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Descripción</label>
                    <input id="prod_desc" name="prod_desc" type="text" value={formData.description || ''} onChange={(e) => setFormData({ ...formData, description: e.target.value })} className="w-full border rounded p-2" />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {formType === 'producto' && (
                      <div>
                        <label className="block font-semibold mb-1">Stock Inicial</label>
                        <input id="prod_stock" name="prod_stock" type="number" step="0.01" required value={formData.stock} onChange={(e) => setFormData({ ...formData, stock: e.target.value })} className="w-full border rounded p-2" />
                      </div>
                    )}
                    <div>
                      <label className="block font-semibold mb-1">Unidad</label>
                      <input id="prod_unit" name="prod_unit" type="text" required value={formData.unit} onChange={(e) => setFormData({ ...formData, unit: e.target.value })} className="w-full border rounded p-2" />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Precio Unit. (Bs.)</label>
                      <input id="prod_price" name="prod_price" type="number" step="0.01" required value={formData.price} onChange={(e) => setFormData({ ...formData, price: e.target.value })} className="w-full border rounded p-2" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold mb-1">Lote Inicial</label>
                      <input id="prod_init_lot" name="prod_init_lot" type="text" value={formData.lot_number || ''} onChange={(e) => setFormData({ ...formData, lot_number: e.target.value })} className="w-full border rounded p-2 font-mono" />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Fecha Caducidad</label>
                      <input id="prod_edate" name="prod_edate" type="date" value={formData.expiry_date || ''} onChange={(e) => setFormData({ ...formData, expiry_date: e.target.value })} className="w-full border rounded p-2" />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Notas de Registro / Auditoría</label>
                    <input id="prod_notes" name="prod_notes" type="text" value={formData.notes || ''} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} className="w-full border rounded p-2" />
                  </div>
                </>
              )}

              {/* MODAL PROVEEDOR */}
              {(formType === 'proveedor' || formType === 'editar_proveedor') && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold mb-1">Código</label>
                      <input id="prov_code" name="prov_code" type="text" required value={formData.code} onChange={(e) => setFormData({ ...formData, code: e.target.value })} className="w-full border rounded p-2" />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Razón Social / Nombre</label>
                      <input id="prov_name" name="prov_name" type="text" required value={formData.business_name} onChange={(e) => setFormData({ ...formData, business_name: e.target.value, name: e.target.value })} className="w-full border rounded p-2" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold mb-1">Tipo Proveedor</label>
                      <input id="prov_type" name="prov_type" type="text" value={formData.provider_type} onChange={(e) => setFormData({ ...formData, provider_type: e.target.value })} className="w-full border rounded p-2" />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Ciudad</label>
                      <input id="prov_city" name="prov_city" type="text" value={formData.city} onChange={(e) => setFormData({ ...formData, city: e.target.value })} className="w-full border rounded p-2" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold mb-1">Teléfono</label>
                      <input id="prov_phone" name="prov_phone" type="text" value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} className="w-full border rounded p-2" />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Contacto Persona</label>
                      <input id="prov_contact" name="prov_contact" type="text" value={formData.contact_person} onChange={(e) => setFormData({ ...formData, contact_person: e.target.value })} className="w-full border rounded p-2" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold mb-1">Calificación</label>
                      <select id="prov_rating" name="prov_rating" value={formData.rating} onChange={(e) => setFormData({ ...formData, rating: e.target.value })} className="w-full border rounded p-2 bg-white">
                        <option value="Excelente">Excelente</option>
                        <option value="Bueno">Bueno</option>
                        <option value="Regular">Regular</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Estado SENASAG</label>
                      <select id="prov_senasag" name="prov_senasag" value={formData.senasag_status} onChange={(e) => setFormData({ ...formData, senasag_status: e.target.value })} className="w-full border rounded p-2 bg-white">
                        <option value="Vigente">Vigente</option>
                        <option value="En Trámite">En Trámite</option>
                        <option value="No Registrado">No Registrado</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              <div className="flex justify-end space-x-2 pt-4">
                <button type="button" onClick={() => setShowModal(false)} className="px-3 py-1.5 border rounded text-gray-600 hover:bg-gray-50 cursor-pointer">Cancelar</button>
                <button type="submit" className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded font-semibold cursor-pointer">Guardar Registro</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CSV PREVIEW */}
      {showCsvModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex justify-center items-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-3xl p-6 relative max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-bold text-gray-800 mb-2">
              Previsualización de Importación Masiva ({csvTargetType.toUpperCase()})
            </h3>
            <p className="text-xs text-gray-500 mb-4">
              Se han detectado {csvPreviewData.length} registros en el archivo CSV. Revise los datos antes de confirmar la subida a la base de datos.
            </p>

            <div className="overflow-x-auto border border-gray-200 rounded-lg mb-4 max-h-60">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-gray-100 border-b">
                    {csvPreviewData.length > 0 && Object.keys(csvPreviewData[0]).map((key) => (
                      <th key={key} className="py-2 px-3 font-bold text-gray-700 uppercase">{key}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {csvPreviewData.map((row, idx) => (
                    <tr key={idx} className="hover:bg-gray-50">
                      {Object.values(row).map((val, vIdx) => (
                        <td key={vIdx} className="py-2 px-3 text-gray-600">{val}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end space-x-2">
              <button
                type="button"
                disabled={isImportingCsv}
                onClick={() => { setShowCsvModal(false); setCsvPreviewData([]); }}
                className="px-4 py-2 border rounded text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isImportingCsv}
                onClick={confirmCsvImport}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded text-xs font-semibold cursor-pointer shadow"
              >
                {isImportingCsv ? 'Importando, por favor espere...' : 'Confirmar e Importar a Base de Datos'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}