import React, { useState } from 'react';
import { ClipboardList, Scale, BookOpen, Factory } from 'lucide-react';
import ProductionPlanningSubModule from './ProductionPlanningSubModule';
import ProductionReconciliationSubModule from './ProductionReconciliationSubModule';
import RecipesSubModule from './RecipesSubModule';

export default function ProductionModule({ userEmail = '' }) {
  const [subTab, setSubTab] = useState('planificacion'); // 'planificacion' | 'conciliacion' | 'recetarios'
  const [refreshKey, setRefreshKey] = useState(0);

  const handleProductionCreated = () => {
    setRefreshKey((k) => k + 1);
    setSubTab('conciliacion');
  };

  return (
    <div className="bg-white rounded-lg shadow border border-gray-200 p-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4 border-b border-gray-200 pb-4">
        <div>
          <h2 className="text-xl font-bold text-gray-800 flex items-center space-x-2">
            <Factory className="w-5 h-5 text-blue-600" />
            <span>Producción y Recetarios APPACREAM</span>
          </h2>
          <p className="text-sm text-gray-500">
            Planificación por sabor y presentación, salida FEFO, conciliación real, costos históricos y recetario adaptativo.
          </p>
        </div>

        <div className="flex bg-gray-100 p-1 rounded-lg space-x-1 flex-wrap">
          <button
            onClick={() => setSubTab('planificacion')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
              subTab === 'planificacion'
                ? 'bg-white text-blue-600 shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>Planificación y Salida</span>
          </button>

          <button
            onClick={() => setSubTab('conciliacion')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
              subTab === 'conciliacion'
                ? 'bg-white text-blue-600 shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Scale className="w-4 h-4" />
            <span>Conciliación e Historial</span>
          </button>

          <button
            onClick={() => setSubTab('recetarios')}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
              subTab === 'recetarios'
                ? 'bg-white text-blue-600 shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>Recetarios</span>
          </button>
        </div>
      </div>

      {subTab === 'planificacion' && (
        <ProductionPlanningSubModule
          key={`plan-${refreshKey}`}
          userEmail={userEmail}
          onProductionCreated={handleProductionCreated}
        />
      )}

      {subTab === 'conciliacion' && (
        <ProductionReconciliationSubModule
          key={`conc-${refreshKey}`}
          userEmail={userEmail}
        />
      )}

      {subTab === 'recetarios' && (
        <RecipesSubModule
          key={`rec-${refreshKey}`}
          userEmail={userEmail}
        />
      )}
    </div>
  );
}