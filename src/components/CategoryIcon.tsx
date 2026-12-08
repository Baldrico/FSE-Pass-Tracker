/**
 * Shared category UI metadata: Lucide icon mapping, dropdown options,
 * compact airside permit tags, and Quick-Fill template grouping.
 */
import {
  Car,
  ClipboardCheck,
  Gauge,
  HardHat,
  KeyRound,
  Plane,
  Truck,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { TimerCategory, TimerTemplate } from '../types/tracker';

export const CATEGORY_OPTIONS: ReadonlyArray<{ value: TimerCategory; label: string }> = [
  { value: 'Airport Pass', label: 'Airport Pass' },
  { value: 'Airside Driving Permit', label: 'Airside Driving Permit (3-Year)' },
  { value: 'Airside Van Pass', label: 'Airside Van Pass (1-Year)' },
  { value: 'Security Clearance', label: 'Security Clearance' },
  { value: 'Vehicle', label: 'Vehicle' },
  { value: 'Training', label: 'Training' },
  { value: 'Tools & Calibration', label: 'Tools & Calibration' },
  { value: 'Other', label: 'Other' },
];

export function getCategoryIcon(category: TimerCategory): LucideIcon {
  switch (category) {
    case 'Airport Pass':
      return Plane;
    case 'Airside Driving Permit':
      return Car;
    case 'Airside Van Pass':
      return Truck;
    case 'Security Clearance':
      return KeyRound;
    case 'Vehicle':
      return Gauge;
    case 'Training':
      return HardHat;
    case 'Tools & Calibration':
      return Wrench;
    case 'Other':
    default:
      return ClipboardCheck;
  }
}

/** Compact label for airside permit badges in timer cards and RRC Matrix cells. */
export function getAirsideShortTag(category: TimerCategory): string {
  if (category === 'Airside Driving Permit') return 'ADP';
  if (category === 'Airside Van Pass') return 'Van';
  return 'Pass';
}

export function getAirportTemplates(templates: readonly TimerTemplate[]): TimerTemplate[] {
  return templates.filter((t) => t.category === 'Airport Pass' && Boolean(t.airportCode));
}

export interface TemplateGroup {
  label: string;
  iconCategory: TimerCategory;
  items: TimerTemplate[];
}

export function groupTemplates(templates: readonly TimerTemplate[]): TemplateGroup[] {
  const groups: TemplateGroup[] = [
    {
      label: 'UK Airports (Inactivity Passes)',
      iconCategory: 'Airport Pass',
      items: templates.filter((t) => t.category === 'Airport Pass'),
    },
    {
      label: 'Airside Permits & Security Clearance',
      iconCategory: 'Security Clearance',
      items: templates.filter(
        (t) =>
          t.category === 'Airside Driving Permit' ||
          t.category === 'Airside Van Pass' ||
          t.category === 'Security Clearance'
      ),
    },
    {
      label: 'Vehicle & Fleet',
      iconCategory: 'Vehicle',
      items: templates.filter((t) => t.category === 'Vehicle'),
    },
    {
      label: 'Health, Safety & Training',
      iconCategory: 'Training',
      items: templates.filter((t) => t.category === 'Training'),
    },
    {
      label: 'Tools, Calibration & Van Kit',
      iconCategory: 'Tools & Calibration',
      items: templates.filter((t) => t.category === 'Tools & Calibration'),
    },
    {
      label: 'Other',
      iconCategory: 'Other',
      items: templates.filter((t) => t.category === 'Other'),
    },
  ];
  return groups.filter((g) => g.items.length > 0);
}
