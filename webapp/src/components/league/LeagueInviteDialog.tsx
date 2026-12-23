import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Stack, Typography } from '@mui/material';
import { ContentCopy } from '@mui/icons-material';

interface LeagueInviteDialogProps {
  open: boolean;
  onClose: () => void;
  code: string;
  onCopyCode: () => void;
  isMobile: boolean;
}

export function LeagueInviteDialog({ open, onClose, code, onCopyCode, isMobile }: LeagueInviteDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      fullScreen={isMobile}
    >
      <DialogTitle>Invita Membri</DialogTitle>
      <DialogContent>
        <Typography variant="body2" gutterBottom>
          Condividi questo codice con i tuoi amici per farli unire alla lega:
        </Typography>
        <Paper
          className="liquid-glass"
          sx={{
            p: 3,
            mt: 2,
            textAlign: 'center',
            border: '1px solid',
            borderColor: 'primary.main',
          }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center" justifyContent="center">
            <ContentCopy color="primary" />
            <Typography variant="h4" fontFamily="monospace" fontWeight={900}>
              {code}
            </Typography>
          </Stack>
        </Paper>
        <Button
          fullWidth
          variant="contained"
          startIcon={<ContentCopy />}
          onClick={onCopyCode}
          sx={{ mt: 2 }}
        >
          Copia Codice
        </Button>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Chiudi</Button>
      </DialogActions>
    </Dialog>
  );
}
