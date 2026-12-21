// Nome breve di un GP dal nome ufficiale, senza sponsor: "MOTUL GRAND PRIX OF VALENCIA" → "Valencia",
// "RED BULL GRAND PRIX OF THE UNITED STATES" → "United States", "AUSTRALIAN GRAND PRIX" → "Australian"
const titleCase = (text: string) =>
  text
    .toLowerCase()
    .replace(/(^|[\s-])(\p{L})/gu, (_, separator: string, letter: string) => separator + letter.toUpperCase());

// Aggettivi usati al posto del paese ("AUSTRALIAN GRAND PRIX")
const ADJECTIVES: Record<string, string> = { AUSTRALIAN: 'Australia' };

export function shortRaceName(name: string): string {
  const clean = name.replace(/\s+/g, ' ').trim();
  const afterOf = clean.match(/(?:GRAND PRIX|GRAN PREMIO|GRANDE PR[EÉ]MIO)\s+(?:OF|DE LA|DE|DI|DEL|DO|DA)\s+(?:THE\s+)?(.+)$/i);
  if (afterOf) {
    const place = afterOf[1]
      .replace(/\s+AND THE\s+.*$/i, '') // "SAN MARINO AND THE RIMINI RIVIERA" → "SAN MARINO"
      .replace(/^REP[UÚ]BLICA\s+/i, ''); // "REPÚBLICA ARGENTINA" → "ARGENTINA"
    return titleCase(place);
  }
  const beforeGp = clean.match(/([^\s]+)\s+(?:GRAND PRIX|GRAN PREMIO)$/i);
  if (beforeGp) return ADJECTIVES[beforeGp[1].toUpperCase()] ?? titleCase(beforeGp[1]);
  return titleCase(clean);
}
