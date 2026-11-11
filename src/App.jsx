import React, { useState, useEffect } from 'react';
import { supabase } from './config/supabase';
import Login from './components/Login';
import Dashboard from './components/Dashboard';

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center font-bold text-gray-600">
        Cargando APPACREAM...
      </div>
    );
  }

  return (
    <div>
      {!session ? <Login /> : <Dashboard session={session} />}
    </div>
  );
}