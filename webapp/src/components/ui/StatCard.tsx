import type { ReactNode } from 'react';
import { Box, Paper, Stack, Typography } from '@mui/material';

// Riquadro con titolo e icona delle schermate di statistiche
export function StatCard({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <Paper sx={{ p: 2, height: '100%' }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
        {icon}
        <Typography fontWeight={900}>{title}</Typography>
      </Stack>
      {children}
    </Paper>
  );
}

// Un numero in evidenza con la sua etichetta
export function Fact({ value, label }: { value: ReactNode; label: ReactNode }) {
  return (
    <Box>
      <Typography variant="h6" fontWeight={900} lineHeight={1.15} textTransform="none">{value}</Typography>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
    </Box>
  );
}
