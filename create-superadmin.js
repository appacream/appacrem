import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_ANON_KEY;

const supabase = createClient(supabaseUrl, supabaseKey);

async function createSuperAdmin() {
  const email = 'marcotina8@gmail.com'; 
  const password = 'TemporalPassword2026*'; // Contraseña temporal inicial

  console.log(`Iniciando registro del Superadmin (${email})...`);

  // 1. Registro en Supabase Auth
  const { data: authData, error: authError } = await supabase.auth.signUp({
    email,
    password,
  });

  if (authError) {
    console.error('❌ Error al registrar en Auth:', authError.message);
    return;
  }

  const userId = authData.user?.id;
  if (!userId) {
    console.error('❌ No se generó el ID de usuario. Verifica si el correo requiere confirmación.');
    return;
  }

  // 2. Obtener el ID del rol superadmin
  const { data: roleData, error: roleError } = await supabase
    .from('roles')
    .select('id')
    .eq('name', 'superadmin')
    .single();

  if (roleError || !roleData) {
    console.error('❌ No se encontró el rol "superadmin" en la tabla roles.');
    return;
  }

  // 3. Crear Perfil de Superadmin
  const { error: profileError } = await supabase
    .from('profiles')
    .insert([
      {
        id: userId,
        first_name: 'Super',
        last_name: 'Admin',
        email: email,
        role_id: roleData.id,
        is_active: true
      }
    ]);

  if (profileError) {
    console.error('❌ Error al crear perfil:', profileError.message);
  } else {
    console.log('----------------------------------------------------');
    console.log('🎉 ¡Superadmin creado exitosamente!');
    console.log(`Email: ${email}`);
    console.log(`Contraseña Temporal: ${password}`);
    console.log('----------------------------------------------------');
  }
}

createSuperAdmin();