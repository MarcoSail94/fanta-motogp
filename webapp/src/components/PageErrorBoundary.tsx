import { Component, type ReactNode } from 'react';
import { CloudOff } from '@mui/icons-material';
import { EmptyState } from './ui/EmptyState';

interface Props {
  // Cambiando pagina dal menu si riprova da capo
  path: string;
  children: ReactNode;
}

// Pagina che non si carica: resta il menu e si può riprovare, invece di uno schermo vuoto
export class PageErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(previous: Props) {
    if (this.state.failed && previous.path !== this.props.path) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <EmptyState
        icon={<CloudOff sx={{ fontSize: 54 }} />}
        title="Pagina non caricata"
        description="Riprova: se non basta, controlla la connessione."
        actionLabel="Riprova"
        onAction={() => window.location.reload()}
      />
    );
  }
}
