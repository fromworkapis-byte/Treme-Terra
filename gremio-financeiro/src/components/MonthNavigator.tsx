// ===== SELETOR DE MÊS REUTILIZÁVEL =====
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './ui';

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

export function monthTitle(monthYear: string): string {
  const [year, month] = monthYear.split('-');
  return `${MONTH_NAMES[Number(month) - 1] || month} de ${year}`;
}

interface MonthNavigatorProps {
  monthYear: string;
  onPrevious: () => void;
  onNext: () => void;
  label?: string;
}

export function MonthNavigator({ monthYear, onPrevious, onNext, label }: MonthNavigatorProps) {
  return (
    <div className="flex items-center gap-1.5" role="group" aria-label={label || 'Selecionar mês'}>
      <Button variant="outline" size="icon" onClick={onPrevious} aria-label="Mês anterior" title="Mês anterior">
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <span className="min-w-[148px] rounded-lg border border-border bg-surface-2 px-3 py-2 text-center text-sm font-semibold text-text-primary sm:min-w-[164px]">
        {monthTitle(monthYear)}
      </span>
      <Button variant="outline" size="icon" onClick={onNext} aria-label="Próximo mês" title="Próximo mês">
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  );
}
