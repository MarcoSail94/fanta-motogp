// webapp/src/pages/ProfilePage.tsx
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Box,
  Typography,
  Card,
  CardContent,
  Grid,
  Button,
  TextField,
  Avatar,
  List,
  ListItem,
  ListItemText,
  ListItemIcon,
  Alert,
  CircularProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Stack,
  Chip,
  IconButton,
  InputAdornment,
} from '@mui/material';
import {
  Lock,
  Edit,
  Save,
  Cancel,
  EmojiEvents,
  Groups,
  Insights,
  AttachMoney,
  CalendarToday,
  CheckCircle,
  Visibility,
  VisibilityOff,
  Logout,
  WorkspacePremium,
  Star
} from '@mui/icons-material';
import { format } from 'date-fns';
import { it } from 'date-fns/locale';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { getProfile, getMyStats } from '../services/api';
import { queryKeys } from '../services/queryKeys';
import api from '../services/api';
import { EmptyState } from '../components/ui/EmptyState';
import { MetricTile } from '../components/ui/MetricTile';
import { PageHeader } from '../components/ui/PageHeader';
import { MyStatsCard } from '../components/profile/MyStatsCard';
import { ReminderSettings } from '../components/profile/ReminderSettings';
import { decimal } from '../utils/numbers';

export default function ProfilePage() {
  const { user, logout, updateUser } = useAuth();
  const { notify } = useNotification();
  const queryClient = useQueryClient();
  
  const [editMode, setEditMode] = useState(false);
  const [showPasswordDialog, setShowPasswordDialog] = useState(false);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  
  // Form states
  const [profileForm, setProfileForm] = useState({
    username: user?.username || '',
    email: user?.email || ''
  });
  
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });

  // Query profilo completo
  const { data: profileData, isLoading: loadingProfile, isError: profileError } = useQuery({
    queryKey: queryKeys.auth.profile,
    queryFn: async () => {
      const response = await getProfile();
      return response.data || response;
    }
  });

  // Query statistiche
  const { data: stats, isLoading: loadingStats } = useQuery({
    queryKey: queryKeys.auth.stats,
    queryFn: getMyStats
  });

  // Mutation aggiornamento profilo
  const updateProfileMutation = useMutation({
    mutationFn: (data: any) => api.put('/auth/profile', data),
    onSuccess: (response) => {
      notify('Profilo aggiornato con successo', 'success');
      updateUser(response.data.user);
      setEditMode(false);
      queryClient.invalidateQueries({ queryKey: queryKeys.auth.profile });
    },
    onError: (error: any) => {
      notify(error.response?.data?.error || 'Errore aggiornamento profilo', 'error');
    }
  });

  // Mutation cambio password
  const changePasswordMutation = useMutation({
    mutationFn: (data: any) => api.post('/auth/change-password', data),
    onSuccess: () => {
      notify('Password aggiornata con successo', 'success');
      setShowPasswordDialog(false);
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    },
    onError: (error: any) => {
      notify(error.response?.data?.error || 'Errore cambio password', 'error');
    }
  });

  const handleSaveProfile = () => {
    updateProfileMutation.mutate(profileForm);
  };

  const handleChangePassword = () => {
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      notify('Le password non coincidono', 'error');
      return;
    }
    
    if (passwordForm.newPassword.length < 6) {
      notify('La password deve essere almeno 6 caratteri', 'error');
      return;
    }
    
    changePasswordMutation.mutate({
      currentPassword: passwordForm.currentPassword,
      newPassword: passwordForm.newPassword
    });
  };

  if (loadingProfile) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight={400}>
        <CircularProgress />
      </Box>
    );
  }

  if (profileError && !user) {
    return <Alert severity="error">Errore nel caricamento del profilo.</Alert>;
  }

  const profileUser = profileData?.user || user;

  const badges = !stats ? [] : [
    { label: 'Campione', value: `x${stats.titles}`, earned: stats.titles > 0, icon: <EmojiEvents sx={{ color: '#FFD700', fontSize: 40 }} /> },
    { label: 'Giornate vinte', value: `x${stats.wins}`, earned: stats.wins > 0, icon: <WorkspacePremium sx={{ color: '#FFD700', fontSize: 40 }} /> },
    { label: 'Podi', value: `x${stats.podiums}`, earned: stats.podiums > 0, icon: <EmojiEvents sx={{ color: '#C0C0C0', fontSize: 40 }} /> },
    { label: 'Veterano', value: '10+ GP', earned: stats.races >= 10, icon: <Star sx={{ color: '#CD7F32', fontSize: 40 }} /> },
  ].filter(badge => badge.earned);

  return (
    <Box>
      <PageHeader
        eyebrow="Account"
        title="Profilo utente"
        subtitle="Gestisci identità, sicurezza e preferenze del tuo account."
        actions={
          <Button variant="outlined" startIcon={<Logout />} onClick={logout}>
            Esci
          </Button>
        }
      />

      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid size={{ xs: 6, md: 3 }}>
          <MetricTile
            label="Leghe"
            value={stats?.leagues ?? '–'}
            helper={stats && (stats.teams === 1 ? '1 squadra' : `${stats.teams} squadre`)}
            icon={<Groups />}
            tone="secondary"
          />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <MetricTile
            label="Giornate vinte"
            value={stats?.wins ?? '–'}
            helper={stats && `su ${stats.rounds}`}
            icon={<EmojiEvents />}
            tone="warning"
          />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <MetricTile
            label="Media punti"
            value={decimal(stats?.average ?? null)}
            helper="a giornata"
            icon={<Insights />}
          />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <MetricTile
            label="Miglior piazzamento"
            value={stats?.bestSeason ? `${stats.bestSeason.position}°` : '–'}
            helper={stats?.bestSeason && `su ${stats.bestSeason.teamsCount}, nel ${stats.bestSeason.season}`}
            icon={<WorkspacePremium />}
            tone="success"
          />
        </Grid>
      </Grid>

      <Grid container spacing={3}>
        {/* Colonna Sinistra - Info Profilo */}
        <Grid size={{ xs: 12, md: 4}}>
          {/* Card Profilo */}
          <Card sx={{ mb: 3 }}>
            <CardContent>
              <Box display="flex" flexDirection="column" alignItems="center">
                <Avatar 
                  sx={{ 
                    width: 120, 
                    height: 120, 
                    mb: 2,
                    background: 'linear-gradient(135deg, #E60023 0%, #FF6B00 100%)',
                    fontSize: '3rem'
                  }}
                >
                  {profileUser?.username?.charAt(0).toUpperCase()}
                </Avatar>
                
                {!editMode ? (
                  <>
                    <Typography variant="h5" gutterBottom>
                      {profileUser?.username}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" gutterBottom>
                      {profileUser?.email}
                    </Typography>

                    <Box width="100%" mt={3}>
                      <List>
                        <ListItem>
                          <ListItemIcon>
                            <AttachMoney />
                          </ListItemIcon>
                          <ListItemText 
                            primary="Crediti Disponibili"
                            secondary={`${profileUser?.credits || 0}€`}
                          />
                        </ListItem>
                        <ListItem>
                          <ListItemIcon>
                            <CalendarToday />
                          </ListItemIcon>
                          <ListItemText 
                            primary="Membro dal"
                            secondary={profileUser?.createdAt ? 
                              format(new Date(profileUser.createdAt), 'MMMM yyyy', { locale: it }) 
                              : 'N/D'
                            }
                          />
                        </ListItem>
                        <ListItem>
                          <ListItemIcon>
                            <CheckCircle color="success" />
                          </ListItemIcon>
                          <ListItemText 
                            primary="Stato Account"
                            secondary={
                              <Chip 
                                label="Attivo" 
                                size="small" 
                                color="success"
                              />
                            }
                          />
                        </ListItem>
                      </List>
                    </Box>

                    <Button
                      variant="outlined"
                      startIcon={<Edit />}
                      onClick={() => setEditMode(true)}
                      fullWidth
                      sx={{ mt: 2 }}
                    >
                      Modifica Profilo
                    </Button>
                  </>
                ) : (
                  <Box width="100%" mt={2}>
                    <TextField
                      fullWidth
                      label="Username"
                      value={profileForm.username}
                      onChange={(e) => setProfileForm({ ...profileForm, username: e.target.value })}
                      margin="normal"
                      inputProps={{ maxLength: 20 }}
                    />
                    <TextField
                      fullWidth
                      label="Email"
                      type="email"
                      value={profileForm.email}
                      onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                      margin="normal"
                    />

                    <Stack direction="row" spacing={2} mt={3}>
                      <Button
                        variant="contained"
                        startIcon={<Save />}
                        onClick={handleSaveProfile}
                        disabled={updateProfileMutation.isPending}
                        fullWidth
                      >
                        Salva
                      </Button>
                      <Button
                        variant="outlined"
                        startIcon={<Cancel />}
                        onClick={() => {
                          setEditMode(false);
                          setProfileForm({
                            username: profileUser?.username || '',
                            email: profileUser?.email || ''
                          });
                        }}
                        fullWidth
                      >
                        Annulla
                      </Button>
                    </Stack>
                  </Box>
                )}
              </Box>
            </CardContent>
          </Card>

          {/* Card Badge e Achievements */}
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Badge e Riconoscimenti
              </Typography>
              {badges.length === 0 ? (
                <EmptyState
                  icon={<WorkspacePremium sx={{ fontSize: 46 }} />}
                  title="Badge in arrivo"
                  description="I riconoscimenti compariranno dopo vittorie, podi e gare completate."
                />
              ) : (
                <Grid container spacing={2}>
                  {badges.map(({ label, value, icon }) => (
                    <Grid key={label} size={{ xs: 4 }}>
                      <Box textAlign="center">
                        {icon}
                        <Typography variant="caption" display="block">{label}</Typography>
                        <Typography variant="body2" fontWeight="bold">{value}</Typography>
                      </Box>
                    </Grid>
                  ))}
                </Grid>
              )}
            </CardContent>
          </Card>
        </Grid>

        {/* Colonna Destra - Statistiche e Impostazioni */}
        <Grid size={{ xs: 12, md: 8}}>
          <MyStatsCard stats={stats} isLoading={loadingStats} />

          <ReminderSettings />

          {/* Card Sicurezza */}
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Sicurezza e Privacy
              </Typography>
              
              <Stack spacing={2}>
                <Button
                  variant="outlined"
                  startIcon={<Lock />}
                  onClick={() => setShowPasswordDialog(true)}
                  fullWidth
                >
                  Cambia Password
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<Logout />}
                  onClick={logout}
                  fullWidth
                >
                  Disconnetti
                </Button>
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Dialog Cambio Password */}
      <Dialog open={showPasswordDialog} onClose={() => setShowPasswordDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Cambia Password</DialogTitle>
        <DialogContent>
          <Stack spacing={3} sx={{ mt: 2 }}>
            <TextField
              type={showCurrentPassword ? 'text' : 'password'}
              label="Password Attuale"
              fullWidth
              value={passwordForm.currentPassword}
              onChange={(e) => setPasswordForm({...passwordForm, currentPassword: e.target.value})}
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                      edge="end"
                    >
                      {showCurrentPassword ? <VisibilityOff /> : <Visibility />}
                    </IconButton>
                  </InputAdornment>
                )
              }}
            />
            
            <TextField
              type={showNewPassword ? 'text' : 'password'}
              label="Nuova Password"
              fullWidth
              value={passwordForm.newPassword}
              onChange={(e) => setPasswordForm({...passwordForm, newPassword: e.target.value})}
              helperText="Minimo 6 caratteri"
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      edge="end"
                    >
                      {showNewPassword ? <VisibilityOff /> : <Visibility />}
                    </IconButton>
                  </InputAdornment>
                )
              }}
            />
            
            <TextField
              type={showConfirmPassword ? 'text' : 'password'}
              label="Conferma Nuova Password"
              fullWidth
              value={passwordForm.confirmPassword}
              onChange={(e) => setPasswordForm({...passwordForm, confirmPassword: e.target.value})}
              error={passwordForm.confirmPassword !== '' && passwordForm.newPassword !== passwordForm.confirmPassword}
              helperText={
                passwordForm.confirmPassword !== '' && passwordForm.newPassword !== passwordForm.confirmPassword
                  ? "Le password non coincidono"
                  : ""
              }
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      edge="end"
                    >
                      {showConfirmPassword ? <VisibilityOff /> : <Visibility />}
                    </IconButton>
                  </InputAdornment>
                )
              }}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => {
            setShowPasswordDialog(false);
            setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
          }}>
            Annulla
          </Button>
          <Button 
            variant="contained"
            onClick={handleChangePassword}
            disabled={
              !passwordForm.currentPassword || 
              !passwordForm.newPassword || 
              passwordForm.newPassword !== passwordForm.confirmPassword ||
              passwordForm.newPassword.length < 6 ||
              changePasswordMutation.isPending
            }
          >
            {changePasswordMutation.isPending ? 'Aggiornamento...' : 'Aggiorna Password'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
