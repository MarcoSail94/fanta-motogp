import { Avatar, Grid, List, ListItem, ListItemAvatar, ListItemText, Typography } from '@mui/material';
import { CalendarToday, Flag, LocationOn } from '@mui/icons-material';
import { format } from 'date-fns';
import { it } from 'date-fns/locale';
import { getGpDate } from '../../utils/raceDates';
import { FORMAT_2027_SEASON } from '../../utils/raceSessions';

export function RaceInfoTab({ race, hasSprint }: { race: any; hasSprint: boolean }) {
  const gpDate = getGpDate(race);

  return (
    <Grid container spacing={3}>
      <Grid size={{ xs: 12, md: 6 }}>
        <Typography variant="h6" fontWeight={900} gutterBottom>
          Dettagli circuito
        </Typography>
        <List>
          <ListItem>
            <ListItemAvatar><Avatar><LocationOn /></Avatar></ListItemAvatar>
            <ListItemText primary="Circuito" secondary={race.circuit} />
          </ListItem>
          <ListItem>
            <ListItemAvatar><Avatar><Flag /></Avatar></ListItemAvatar>
            <ListItemText primary="Paese" secondary={race.country} />
          </ListItem>
          <ListItem>
            <ListItemAvatar><Avatar><CalendarToday /></Avatar></ListItemAvatar>
            <ListItemText primary="Data GP" secondary={format(gpDate, 'dd MMMM yyyy', { locale: it })} />
          </ListItem>
        </List>
      </Grid>
      <Grid size={{ xs: 12, md: 6 }}>
        <Typography variant="h6" fontWeight={900} gutterBottom>
          Weekend
        </Typography>
        <List>
          {(race.season >= FORMAT_2027_SEASON
            ? [
                ['FP1', 'Prime prove libere'],
                ['FP2', 'Seconde prove libere'],
                ...(hasSprint ? [['SQ', 'Sprint Qualifying']] : []),
                ['FP3', 'Terze prove libere'],
                ['Q', 'Qualifiche'],
                ...(hasSprint ? [['S', 'Sprint']] : []),
                ['GP', 'Gara principale'],
              ]
            : [
                ['FP1', 'Prime prove libere'],
                ['PR', 'Prequalifiche'],
                ['Q', 'Qualifiche'],
                ...(hasSprint ? [['S', 'Sprint']] : []),
                ['GP', 'Gara principale'],
              ]
          ).map(([label, text]) => (
            <ListItem key={label}>
              <ListItemAvatar>
                <Avatar sx={{ bgcolor: label === 'GP' ? 'primary.main' : 'secondary.main' }}>
                  {label}
                </Avatar>
              </ListItemAvatar>
              <ListItemText primary={text} secondary={label === 'GP' ? format(gpDate, 'dd MMM HH:mm', { locale: it }) : 'Programma ufficiale weekend'} />
            </ListItem>
          ))}
        </List>
      </Grid>
    </Grid>
  );
}
