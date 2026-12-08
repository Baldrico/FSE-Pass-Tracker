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
import type { TimerCategory } from '../types/tracker';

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
