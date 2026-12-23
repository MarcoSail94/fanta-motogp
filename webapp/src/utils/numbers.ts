// "12,5" con il segno meno tipografico; un trattino quando il valore non c'è
export const decimal = (value: number | null, digits = 1) =>
  value === null
    ? '–'
    : value.toLocaleString('it-IT', { minimumFractionDigits: 0, maximumFractionDigits: digits }).replace('-', '−');

export const roundsText = (count: number) => `${count} ${count === 1 ? 'giornata' : 'giornate'}`;
