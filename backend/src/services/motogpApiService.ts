// backend/src/services/motogpApiService.ts
import { syncRaceCalendar } from './motogp/calendar';
import { syncRiders } from './motogp/riders';
import { syncRaceResults } from './motogp/syncRace';
import { syncSession } from './motogp/syncSession';
import { calculateTeamScores } from './teamScores';

export { CATEGORY_MAPPING } from './motogp/api';

// Punto di accesso unico alla sincronizzazione MotoGP per controller, script e processi a matrice
export const motogpApi = { syncRiders, syncRaceCalendar, syncRaceResults, syncSession, calculateTeamScores };
