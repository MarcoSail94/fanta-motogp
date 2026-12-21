// Dettagli delle classifiche ufficiali MotoGP: distacchi e velocità di ogni pilota, condizioni
// della sessione (pista, meteo, temperature) e record (giro più veloce, record della pista).

export type DetailSession = 'RACE' | 'SPRINT' | 'QUALIFYING' | 'FP1' | 'FP2' | 'FP3' | 'PR' | 'SPRINT_QUALIFYING';

export interface ResultDetails {
  gapFirst: number | null;
  lapsBehind: number | null;
  averageSpeed: number | null;
  topSpeed: number | null;
}

const toNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const number = typeof value === 'number' ? value : parseFloat(String(value).replace(',', '.'));
  return Number.isFinite(number) ? number : null;
};

// "16º", "59%", " 22 " → 16, 59, 22
export const parseConditionNumber = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  const match = String(value).match(/-?\d+(?:[.,]\d+)?/);
  return match ? Math.round(parseFloat(match[0].replace(',', '.'))) : null;
};

// L'API segna "INSTND" chi è classificato; i ritirati hanno un "gap.lap" che conta i giri mancanti
const isClassifiedRow = (row: any) => row?.position !== null && row?.position !== undefined && row?.status !== 'OUTSTND';

export const resultDetails = (row: any, session: DetailSession): ResultDetails => {
  if (session === 'RACE' || session === 'SPRINT') {
    const classified = isClassifiedRow(row);
    return {
      gapFirst: classified ? toNumber(row?.gap?.first) : null,
      lapsBehind: classified ? (toNumber(row?.gap?.lap) ?? 0) : null,
      averageSpeed: toNumber(row?.average_speed),
      topSpeed: toNumber(row?.top_speed),
    };
  }
  return { gapFirst: null, lapsBehind: null, averageSpeed: null, topSpeed: toNumber(row?.top_speed) };
};

export interface SessionReportData {
  track: string | null;
  weather: string | null;
  airTemp: number | null;
  groundTemp: number | null;
  humidity: number | null;
  fastestLapRiderApiId: string | null;
  fastestLapTime: string | null;
  fastestLapNumber: number | null;
  fastestLapSpeed: number | null;
  fastestLapIsRecord: boolean;
  circuitRecordRider: string | null;
  circuitRecordTime: string | null;
  circuitRecordSpeed: number | null;
  circuitRecordYear: number | null;
}

// Il pilota di un record: nelle classifiche ha "riders_id" (lo stesso UUID dei piloti salvati)
const recordRiderApiId = (record: any): string | null =>
  record?.rider?.riders_api_uuid ?? record?.rider?.riders_id ?? null;

// Tempo del giro senza lo zero iniziale: "01:29.458" → "1:29.458"
export const formatLapTime = (time: unknown): string | null => {
  if (!time) return null;
  return String(time).trim().replace(/^0(\d:)/, '$1');
};

// "01:29.458" → 89.458 secondi
export const lapSeconds = (time: unknown): number | null => {
  if (!time) return null;
  const parts = String(time).trim().split(':').map(Number);
  if (parts.length < 2 || parts.some(part => Number.isNaN(part))) return null;
  return parts.reduce((total, part) => total * 60 + part, 0);
};

export const buildSessionReport = (apiSession: any, records: unknown): SessionReportData => {
  const list = Array.isArray(records) ? records : [];
  const fastest = list.find((record: any) => record?.type === 'fastestLap');
  const circuitRecord = list.find((record: any) => record?.type === 'recordLap');
  // Record della gara prima di questo GP: l'indicatore "isNewRecord" dell'API vale sempre true,
  // quindi il nuovo record si riconosce confrontando i tempi
  const previousRaceRecord = list.find((record: any) => record?.type === 'bestLap');
  const fastestTime = lapSeconds(fastest?.bestLap?.time);
  const recordTime = lapSeconds(previousRaceRecord?.bestLap?.time);
  const condition = apiSession?.condition ?? {};

  return {
    track: condition.track ?? null,
    weather: condition.weather ?? null,
    airTemp: parseConditionNumber(condition.air),
    groundTemp: parseConditionNumber(condition.ground),
    humidity: parseConditionNumber(condition.humidity),
    fastestLapRiderApiId: fastest ? recordRiderApiId(fastest) : null,
    fastestLapTime: formatLapTime(fastest?.bestLap?.time),
    fastestLapNumber: toNumber(fastest?.bestLap?.number),
    fastestLapSpeed: toNumber(fastest?.speed),
    fastestLapIsRecord: fastestTime !== null && recordTime !== null && fastestTime < recordTime,
    circuitRecordRider: circuitRecord?.rider?.full_name?.trim() ?? null,
    circuitRecordTime: formatLapTime(circuitRecord?.bestLap?.time),
    circuitRecordSpeed: toNumber(circuitRecord?.speed),
    circuitRecordYear: toNumber(circuitRecord?.year),
  };
};
