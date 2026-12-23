import type { ReactNode } from 'react';
import { Paper, Stack, Tab, Tabs, Typography } from '@mui/material';
import { BarChart, EmojiEvents, Settings, SportsMotorsports } from '@mui/icons-material';

function LeagueTabLabel({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <Stack spacing={0.35} alignItems="center" sx={{ minWidth: 0 }}>
      {icon}
      <Typography
        variant="caption"
        sx={{
          fontWeight: 800,
          lineHeight: 1,
          maxWidth: '100%',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {label}
      </Typography>
    </Stack>
  );
}

interface LeagueTabsProps {
  value: number;
  onChange: (value: number) => void;
  isAdmin: boolean;
  isMobile: boolean;
}

export function LeagueTabs({ value, onChange, isAdmin, isMobile }: LeagueTabsProps) {
  return (
    <Paper
      className="liquid-glass-nav"
      sx={{
        mb: 1.5,
        borderRadius: 3,
        overflow: 'hidden',
        position: { xs: 'sticky', md: 'static' },
        top: { xs: 76, md: 'auto' },
        zIndex: 95,
      }}
    >
      <Tabs
        value={value}
        onChange={(_, v) => onChange(v)}
        variant={isMobile ? 'fullWidth' : 'standard'}
        scrollButtons={false}
        sx={{
          '& .MuiTabs-flexContainer': {
            gap: 0,
          },
          '& .MuiTab-root': {
            minWidth: 0,
            minHeight: { xs: 64, sm: 58 },
            px: { xs: 0.5, sm: 2 },
            mx: 0.25,
            py: 1,
          },
        }}
      >
        <Tab
          label={<LeagueTabLabel icon={<EmojiEvents fontSize="small" />} label="Classifica" />}
        />
        <Tab
          label={<LeagueTabLabel icon={<SportsMotorsports fontSize="small" />} label="Lineup" />}
        />
        <Tab
          label={<LeagueTabLabel icon={<BarChart fontSize="small" />} label="Stats" />}
        />
        {isAdmin && (
          <Tab
            label={<LeagueTabLabel icon={<Settings fontSize="small" />} label="Admin" />}
          />
        )}
      </Tabs>
    </Paper>
  );
}
