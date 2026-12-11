// Törzsadat-mentés zárja: amíg egy mentés fut, a második koppintás nem indít újat.
import { useEffect, useState } from 'preact/hooks';

let fut = false;
const figyelok = new Set();

function allit(ertek) {
  fut = ertek;
  figyelok.forEach((f) => f(ertek));
}

/** Lefuttatja a mentést, ha nem fut már egy; különben null. */
export async function zarral(muvelet) {
  if (fut) return null;
  allit(true);
  try {
    return await muvelet();
  } finally {
    allit(false);
  }
}

/** true, amíg egy törzsadat-mentés fut (a Mentés gomb tiltásához). */
export function useMentesFut() {
  const [ertek, setErtek] = useState(fut);
  useEffect(() => {
    figyelok.add(setErtek);
    return () => figyelok.delete(setErtek);
  }, []);
  return ertek;
}
