import React from 'react';

interface KpiCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
  accent?: 'navy' | 'teal' | 'available' | 'occupied' | 'reserved';
}

export const KpiCard: React.FC<KpiCardProps> = ({
  title,
  value,
  subtitle,
  icon,
  accent = 'teal',
}) => {
  const accentMap = {
    navy: 'bg-primary-navy/10 text-primary-navy dark:bg-dark-primary/15 dark:text-dark-primary',
    teal: 'bg-light-teal text-accent-teal dark:bg-accent-teal/15 dark:text-dark-secondary',
    available: 'bg-available-tint text-available dark:bg-available/15',
    occupied: 'bg-occupied-tint text-occupied dark:bg-occupied/15',
    reserved: 'bg-reserved-tint text-reserved dark:bg-reserved/15',
  };

  return (
    <div className="bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-gutter-lg flex items-start justify-between gap-gutter-md">
      <div className="flex flex-col gap-1 min-w-0">
        <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant font-medium">
          {title}
        </span>
        <span className="text-headline-lg text-light-on-surface dark:text-dark-on-surface font-semibold tracking-tight">
          {value}
        </span>
        {subtitle && (
          <span className="text-body-sm text-secondary-text dark:text-dark-on-surface-variant truncate">
            {subtitle}
          </span>
        )}
      </div>
      <div className={`w-10 h-10 rounded-DEFAULT flex items-center justify-center shrink-0 ${accentMap[accent]}`}>
        {icon}
      </div>
    </div>
  );
};
