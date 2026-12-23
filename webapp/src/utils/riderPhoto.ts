// Le foto ufficiali sono PNG da circa 4 MB l'una: online le rimpicciolisce Vercel, che ne tiene una copia per un mese.
// Larghezza, qualità e sito sono quelli ammessi da "images" in vercel.json: con valori diversi Vercel dà errore.
// Una misura sola per tutta l'app: passando dall'elenco alla scheda del pilota la foto è già nel browser.
const PHOTO_SITE = 'https://photos.motogp.com/riders/';

export function riderPhoto(photoUrl: string) {
  // In sviluppo quel servizio non c'è
  if (!import.meta.env.PROD || !photoUrl.startsWith(PHOTO_SITE)) return photoUrl;

  return `/_vercel/image?url=${encodeURIComponent(photoUrl)}&w=640&q=75`;
}
