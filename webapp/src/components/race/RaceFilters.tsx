import type { ReactNode } from 'react';
import { Box, Typography } from '@mui/material';
import { Speed, SportsScore, Timer } from '@mui/icons-material';
import type { Category } from '../../types';
import { categoryLabel } from '../../utils/categories';
import { FORMAT_2027_SEASON, type RaceSession } from '../../utils/raceSessions';

const CATEGORIES: Category[] = ['MOTOGP', 'MOTO2', 'MOTO3'];

const categoryColors: Record<Category, string> = {
  MOTOGP: '#E60023',
  MOTO2: '#FF6B00',
  MOTO3: '#1976D2',
};

interface SessionOption {
  value: RaceSession;
  label: string;
  icon?: ReactNode;
  sprintOnly?: boolean;
  motogpOnly?: boolean;
  // Formato del weekend in cui esiste la sessione: fino al 2026 o dal 2027
  format?: 'until2026' | 'from2027';
}

// In ordine inverso rispetto al weekend: prima le sessioni più recenti
const SESSION_OPTIONS: SessionOption[] = [
  { value: 'race', label: 'Gara', icon: <SportsScore fontSize="small" /> },
  { value: 'sprint', label: 'Sprint', icon: <Speed fontSize="small" />, sprintOnly: true },
  { value: 'qualifying', label: 'Qualifiche', icon: <Timer fontSize="small" /> },
  { value: 'fp3', label: 'FP3', format: 'from2027' },
  { value: 'spq', label: 'Sprint Q', format: 'from2027', sprintOnly: true, motogpOnly: true },
  { value: 'pr', label: 'PR', format: 'until2026' },
  { value: 'fp2', label: 'FP2' },
  { value: 'fp1', label: 'FP1' },
];

const isSessionInFormat = (option: SessionOption, season: number) =>
  !option.format || (option.format === 'from2027' ? season >= FORMAT_2027_SEASON : season < FORMAT_2027_SEASON);

function FilterButton({
  selected,
  children,
  accent = '#E60023',
  onClick,
}: {
  selected: boolean;
  children: ReactNode;
  accent?: string;
  onClick: () => void;
}) {
  return (
    <Box
      component="button"
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      sx={{
        width: '100%',
        minWidth: 0,
        minHeight: 42,
        px: 1,
        py: 0.75,
        borderRadius: 1.5,
        border: '1px solid',
        borderColor: selected ? `${accent}CC` : 'rgba(255,255,255,0.15)',
        backgroundImage: selected
          ? `linear-gradient(135deg, ${accent}30, rgba(255,255,255,0.08)), radial-gradient(circle at 18% 0%, rgba(255,255,255,0.22), transparent 36%)`
          : 'linear-gradient(135deg, rgba(255,255,255,0.10), rgba(255,255,255,0.035)), radial-gradient(circle at 18% 0%, rgba(255,255,255,0.14), transparent 36%)',
        bgcolor: selected ? `${accent}18` : 'rgba(18,18,25,0.58)',
        backdropFilter: 'blur(18px) saturate(170%)',
        WebkitBackdropFilter: 'blur(18px) saturate(170%)',
        boxShadow: selected
          ? `0 12px 28px ${accent}22, inset 0 1px 0 rgba(255,255,255,0.16)`
          : 'inset 0 1px 0 rgba(255,255,255,0.08)',
        color: selected ? 'text.primary' : 'text.secondary',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 0.75,
        font: 'inherit',
        fontWeight: selected ? 900 : 700,
        cursor: 'pointer',
        transition: 'border-color 0.2s ease, background-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease',
        '&:hover': {
          borderColor: `${accent}CC`,
          bgcolor: `${accent}18`,
          boxShadow: `0 10px 24px ${accent}1F, inset 0 1px 0 rgba(255,255,255,0.14)`,
        },
        '&:active': {
          transform: 'scale(0.98)',
        },
        '& svg': {
          fontSize: 18,
          flexShrink: 0,
        },
      }}
    >
      {children}
    </Box>
  );
}

export function SessionFilter({
  value,
  onChange,
  hasSprint,
  season,
  category,
}: {
  value: RaceSession;
  onChange: (value: RaceSession) => void;
  hasSprint: boolean;
  season: number;
  category: Category;
}) {
  const options = SESSION_OPTIONS.filter((option) =>
    (!option.sprintOnly || hasSprint) &&
    (!option.motogpOnly || category === 'MOTOGP') &&
    isSessionInFormat(option, season)
  );

  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'repeat(3, minmax(0, 1fr))', sm: `repeat(${options.length}, minmax(0, 1fr))` },
        gap: 1,
      }}
    >
      {options.map((option) => (
        <FilterButton
          key={option.value}
          selected={value === option.value}
          accent={option.value === 'race' ? '#E60023' : option.value === 'sprint' ? '#FF6B00' : '#FFFFFF'}
          onClick={() => onChange(option.value)}
        >
          {option.icon}
          <Typography variant="caption" fontWeight="inherit" noWrap>
            {option.label}
          </Typography>
        </FilterButton>
      ))}
    </Box>
  );
}

export function CategoryFilter({
  value,
  onChange,
}: {
  value: Category;
  onChange: (value: Category) => void;
}) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1 }}>
      {CATEGORIES.map((category) => (
        <FilterButton
          key={category}
          selected={value === category}
          accent={categoryColors[category]}
          onClick={() => onChange(category)}
        >
          <Box
            sx={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              bgcolor: categoryColors[category],
              flexShrink: 0,
            }}
          />
          <Typography variant="caption" fontWeight="inherit" noWrap>
            {categoryLabel(category)}
          </Typography>
        </FilterButton>
      ))}
    </Box>
  );
}
