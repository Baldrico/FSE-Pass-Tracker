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
