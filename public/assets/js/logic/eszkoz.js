// Egy belépett eszköz emberi neve a böngésző azonosítójából (user agent), pl. „Android telefon – Chrome”.

function rendszer(ua) {
  if (/iPad/.test(ua)) return 'iPad';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android telefon' : 'Android tablet';
  // Az iPad Safari asztali gépnek mondja magát; az érintőképernyő árulja el, de a szerver ezt nem látja.
  if (/Macintosh|Mac OS X/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows';
  if (/CrOS/.test(ua)) return 'Chromebook';
  if (/Linux/.test(ua)) return 'Linux';
  return null;
}

function bongeszo(ua) {
  if (/Edg\//.test(ua)) return 'Edge';
  if (/SamsungBrowser\//.test(ua)) return 'Samsung Internet';
  if (/OPR\//.test(ua)) return 'Opera';
  if (/Firefox\/|FxiOS\//.test(ua)) return 'Firefox';
  if (/Chrome\/|CriOS\//.test(ua)) return 'Chrome';
  if (/Safari\//.test(ua)) return 'Safari';
  return null;
}

export function eszkozNeve(ua) {
  const r = rendszer(ua ?? '');
  const b = bongeszo(ua ?? '');
  if (r && b) return `${r} – ${b}`;
  return r ?? b ?? 'Ismeretlen eszköz';
}
