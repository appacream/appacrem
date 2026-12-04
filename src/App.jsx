import React, { useEffect, useState } from 'react';
import { supabase } from './config/supabase';
import Login from './components/Login';
import Dashboard from './components/Dashboard';

export default function App() {
  const [session, setSession] = useState(null);
  const [isRecovery, setIsRecovery] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      setSession(currentSession);
      if (window.location.hash && window.location.hash.includes('type=recovery')) {
        setIsRecovery(true);
      }
      setLoading(false);
    });

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecovery(true);
      }
      setSession(nextSession);
    });

    return () => subscription.unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-900 text-white text-sm">
        Cargando APPACREAM...
      </div>
    );
  }

  if (isRecovery || !session) {
    return (
      <Login
        recoveryMode={isRecovery}
        onRecoveryDone={() => setIsRecovery(false)}
      />
    );
  }

  return <Dashboard session={session} />;
}