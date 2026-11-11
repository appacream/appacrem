import { supabase } from './src/config/supabase.js';

async function testConnection() {
  console.log('Probando conexión con Supabase...');

  // Intentamos hacer una consulta simple a la tabla roles
  const { data, error } = await supabase.from('roles').select('*');

  if (error) {
    console.error('❌ Error al conectar con Supabase:', error.message);
  } else {
    console.log('✅ ¡Conexión exitosa con Supabase!');
    console.log('Datos obtenidos de la tabla roles:', data);
  }
}

testConnection();