import { useEffect, useState } from 'preact/hooks';

/** true, ha a böngésző szerint van hálózat. (A szerver elérhetőségét a szinkron dönti el.) */
export function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const be = () => setOnline(true);
    const ki = () => setOnline(false);
    addEventListener('online', be);
    addEventListener('offline', ki);
    return () => {
      removeEventListener('online', be);
      removeEventListener('offline', ki);
    };
  }, []);
  return online;
}
