import { useState } from 'react';
import {
  Box, Button, Card, CardContent, Divider, FormControl, FormControlLabel, Grid, InputLabel, MenuItem, Select, Stack,
  Switch, Typography
} from '@mui/material';
import { Groups, Lock, NotificationsActive, Share } from '@mui/icons-material';
import { LeagueSeasonArchive } from '../LeagueSeasonArchive';
import { LeagueInviteDialog } from './LeagueInviteDialog';
import type { useLeagueSettings } from '../../hooks/useLeagueSettings';

interface LeagueAdminTabProps {
  leagueId: string;
  league: any;
  season: number;
  settings: ReturnType<typeof useLeagueSettings>;
  isMobile: boolean;
  onShareCode: () => void;
}

export function LeagueAdminTab({ leagueId, league, season, settings, isMobile, onShareCode }: LeagueAdminTabProps) {
  const { teamsLocked, setTeamsLocked, lineupVisibility, setLineupVisibility, save, isSaving } = settings;
  const [showInviteDialog, setShowInviteDialog] = useState(false);

  return (
    <>
      <Grid container spacing={isMobile ? 2 : 3}>
        {/* Impostazioni Lega */}
        <Grid size={{ xs: 12, md: 6}}>
          <Card>
            <CardContent>
              <Typography
                variant={isMobile ? "subtitle1" : "h6"}
                gutterBottom
                fontWeight="bold"
              >
                Impostazioni Lega
              </Typography>

              <Stack spacing={3}>
                <Box>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={teamsLocked}
                        onChange={(e) => setTeamsLocked(e.target.checked)}
                        size={isMobile ? "small" : "medium"}
                      />
                    }
                    label={
                      <Typography variant={isMobile ? "body2" : "body1"}>
                        Blocca Modifiche Team
                      </Typography>
                    }
                  />
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    display="block"
                    ml={isMobile ? 5 : 7}
                    sx={{ fontSize: isMobile ? '0.7rem' : '0.75rem' }}
                  >
                    Impedisce ai membri di modificare i roster
                  </Typography>
                </Box>

                <FormControl fullWidth size={isMobile ? "small" : "medium"}>
                  <InputLabel>Visibilità Lineup</InputLabel>
                  <Select
                    value={lineupVisibility}
                    onChange={(e) => setLineupVisibility(e.target.value)}
                    label="Visibilità Lineup"
                  >
                    <MenuItem value="ALWAYS_VISIBLE">Sempre Visibile</MenuItem>
                    <MenuItem value="AFTER_DEADLINE">Solo dopo deadline</MenuItem>
                  </Select>
                </FormControl>

                <Button
                  variant="contained"
                  onClick={save}
                  disabled={isSaving}
                  size={isMobile ? "small" : "medium"}
                >
                  {isSaving ? 'Salvataggio...' : 'Salva'}
                </Button>
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        {/* Azioni Rapide */}
        <Grid size={{ xs: 12, md: 6}}>
          <Card>
            <CardContent>
              <Typography
                variant={isMobile ? "subtitle1" : "h6"}
                gutterBottom
                fontWeight="bold"
              >
                Azioni Rapide
              </Typography>

              <Stack spacing={2}>
                <Button
                  variant="outlined"
                  startIcon={<Share />}
                  onClick={onShareCode}
                  fullWidth
                  size={isMobile ? "small" : "medium"}
                >
                  Condividi Codice
                </Button>

                <Button
                  variant="outlined"
                  startIcon={<Groups />}
                  onClick={() => setShowInviteDialog(true)}
                  fullWidth
                  size={isMobile ? "small" : "medium"}
                >
                  Invita Membri
                </Button>

                <Button
                  variant="outlined"
                  startIcon={<NotificationsActive />}
                  fullWidth
                  size={isMobile ? "small" : "medium"}
                  disabled
                >
                  Invia Notifica
                </Button>

                <Divider />

                <Button
                  variant="outlined"
                  color="warning"
                  startIcon={<Lock />}
                  fullWidth
                  size={isMobile ? "small" : "medium"}
                  disabled
                >
                  Chiudi Iscrizioni
                </Button>
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        {/* Chiusura stagione: archivio e nuovo mercato */}
        <Grid size={12}>
          <LeagueSeasonArchive leagueId={leagueId} currentSeason={season} />
        </Grid>

        {/* Info Lega */}
        <Grid size={12}>
          <Card>
            <CardContent>
              <Typography
                variant={isMobile ? "subtitle1" : "h6"}
                gutterBottom
                fontWeight="bold"
              >
                Informazioni Lega
              </Typography>

              <Grid container spacing={2}>
                <Grid size={{ xs: 6, sm: 3}}>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontSize: isMobile ? '0.7rem' : '0.75rem' }}
                  >
                    Codice Lega
                  </Typography>
                  <Typography variant={isMobile ? "body1" : "h6"}>
                    {league.code}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 6, sm: 3}}>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontSize: isMobile ? '0.7rem' : '0.75rem' }}
                  >
                    Membri
                  </Typography>
                  <Typography variant={isMobile ? "body1" : "h6"}>
                    {league.currentTeams}/{league.maxTeams}
                  </Typography>
                </Grid>
                <Grid size={{ xs: 6, sm: 3}}>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontSize: isMobile ? '0.7rem' : '0.75rem' }}
                  >
                    Budget
                  </Typography>
                  <Typography variant={isMobile ? "body1" : "h6"}>
                    {league.budget}€
                  </Typography>
                </Grid>
                <Grid size={{ xs: 6, sm: 3}}>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontSize: isMobile ? '0.7rem' : '0.75rem' }}
                  >
                    Lineup
                  </Typography>
                  <Typography variant={isMobile ? "body1" : "h6"}>
                    {lineupVisibility === 'ALWAYS_VISIBLE' ? 'Sempre visibili' : 'Dopo deadline'}
                  </Typography>
                </Grid>
              </Grid>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <LeagueInviteDialog
        open={showInviteDialog}
        onClose={() => setShowInviteDialog(false)}
        code={league.code}
        onCopyCode={onShareCode}
        isMobile={isMobile}
      />
    </>
  );
}
