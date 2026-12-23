import { Chip, Grid, IconButton, Paper, Stack, Tooltip, Typography } from '@mui/material';
import { ContentCopy, EmojiEvents, Groups, Lock, Refresh, SportsMotorsports } from '@mui/icons-material';

interface LeagueHeaderProps {
  league: any;
  // Il team dell'utente in questa lega, se ne ha uno
  myTeam?: { name: string };
  teamCount: number;
  isMobile: boolean;
  onShareCode: () => void;
  onRefresh: () => void;
}

export function LeagueHeader({ league, myTeam, teamCount, isMobile, onShareCode, onRefresh }: LeagueHeaderProps) {
  return (
    <Paper
      className="liquid-glass-strong"
      sx={{
        p: { xs: 2, md: 2.5 },
        mb: 2,
        overflow: 'hidden',
        position: 'relative',
        backgroundImage: `
          linear-gradient(135deg, rgba(230,0,35,0.34), rgba(18,18,25,0.78) 46%, rgba(255,255,255,0.04)),
          radial-gradient(circle at 92% 2%, rgba(255,107,0,0.20), transparent 30%)
        `,
        color: 'white',
        border: '1px solid rgba(230,0,35,0.30)',
      }}
    >
      <EmojiEvents
        sx={{
          position: 'absolute',
          right: { xs: -58, md: 20 },
          top: { xs: -56, md: -52 },
          fontSize: { xs: 190, md: 260 },
          opacity: 0.055,
          transform: 'rotate(10deg)',
        }}
      />
      <Grid container alignItems="flex-start" spacing={2} sx={{ position: 'relative' }}>
        <Grid size={{ xs: 12, md: 9 }}>
          <Typography variant="overline" sx={{ fontWeight: 900, opacity: 0.72, letterSpacing: 2 }}>
            Hub lega
          </Typography>
          <Typography
            variant={isMobile ? 'h5' : 'h4'}
            sx={{ fontWeight: 900, textTransform: 'uppercase', lineHeight: 1.04, mb: 1.5 }}
          >
            {league.name}
          </Typography>
          <Stack
            direction="row"
            spacing={0.75}
            flexWrap="wrap"
            useFlexGap
            sx={{
              '& .MuiChip-root': {
                maxWidth: '100%',
                bgcolor: 'rgba(255,255,255,0.14)',
                color: 'white',
                border: '1px solid rgba(255,255,255,0.14)',
              },
              '& .MuiChip-label': {
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              },
            }}
          >
            <Chip
              icon={<ContentCopy sx={{ color: 'white !important' }} />}
              label={`Codice: ${league.code}`}
              onClick={onShareCode}
              size={isMobile ? 'small' : 'medium'}
              sx={{
                fontSize: isMobile ? '0.7rem' : '0.875rem',
                '&:hover': { backgroundColor: 'rgba(255,255,255,0.22)' },
              }}
            />
            <Chip
              icon={<Groups sx={{ color: 'white !important' }} />}
              label={`${teamCount}/${league.maxTeams} team`}
              size={isMobile ? 'small' : 'medium'}
              sx={{ fontSize: isMobile ? '0.7rem' : '0.875rem' }}
            />
            <Chip
              icon={<SportsMotorsports sx={{ color: 'white !important' }} />}
              label={myTeam ? `Team: ${myTeam.name}` : 'Team da creare'}
              size={isMobile ? 'small' : 'medium'}
              sx={{ fontSize: isMobile ? '0.7rem' : '0.875rem' }}
            />
            {league.teamsLocked && (
              <Chip
                icon={<Lock sx={{ color: 'white !important' }} />}
                label="Team bloccati"
                size={isMobile ? 'small' : 'medium'}
                sx={{
                  bgcolor: 'rgba(230,0,35,0.28) !important',
                  borderColor: 'rgba(230,0,35,0.45) !important',
                  fontSize: isMobile ? '0.7rem' : '0.875rem',
                }}
              />
            )}
          </Stack>
        </Grid>

        <Grid size={{ xs: 12, md: 3 }} sx={{ textAlign: { xs: 'left', md: 'right' } }}>
          <Stack
            direction="row"
            spacing={1}
            justifyContent={{ xs: 'flex-start', md: 'flex-end' }}
            alignItems="center"
          >
            <Tooltip title="Aggiorna Dati">
              <IconButton
                color="inherit"
                onClick={() => onRefresh()}
                sx={{
                  backgroundColor: 'rgba(255,255,255,0.12)',
                  border: '1px solid rgba(255,255,255,0.14)',
                  '&:hover': { backgroundColor: 'rgba(255,255,255,0.20)' },
                }}
                size={isMobile ? 'small' : 'medium'}
              >
                <Refresh />
              </IconButton>
            </Tooltip>
          </Stack>
        </Grid>
      </Grid>
    </Paper>
  );
}
