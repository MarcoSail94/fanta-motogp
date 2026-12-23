import { Tooltip } from '@mui/material';
import { Timer } from '@mui/icons-material';

const FASTEST_LAP_COLOR = '#b388ff';

export function FastestLapMark() {
  return (
    <Tooltip title="Giro più veloce">
      <Timer aria-label="Giro più veloce" sx={{ fontSize: 16, color: FASTEST_LAP_COLOR, flexShrink: 0 }} />
    </Tooltip>
  );
}
