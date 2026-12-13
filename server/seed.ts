/**
 * Default timer templates (UK airports + compliance domains) and deterministic
 * demo seed data generator. Also runnable as a CLI (`tsx server/seed.ts --reset`).
 */
import { addDays, todayIso } from '../src/domain/statusEngine';
import type {
  ActivityLogEntry,
  LocationLogEntry,
  SiteLocation,
  TemplateLogEntry,
  TimerTemplate,
  TrackerItem,
  UserProfile,
} from '../src/types/tracker';

export interface StoreData {
  users: UserProfile[];
  templates: TimerTemplate[];
  items: TrackerItem[];
  auditLog: ActivityLogEntry[];
  locations: SiteLocation[];
  locationLog: LocationLogEntry[];
  templateLog: TemplateLogEntry[];
}

const AIRPORTS: Array<{
  code: string;
  name: string;
  intervalDays: number;
  warningDays: number;
}> = [
  { code: 'BFS', name: 'Belfast', intervalDays: 30, warningDays: 21 },
  { code: 'BHX', name: 'Birmingham', intervalDays: 60, warningDays: 21 },
  { code: 'BRS', name: 'Bristol', intervalDays: 90, warningDays: 21 },
  { code: 'CWL', name: 'Cardiff', intervalDays: 60, warningDays: 21 },
  { code: 'EDI', name: 'Edinburgh', intervalDays: 60, warningDays: 21 },
  { code: 'LGW', name: 'Gatwick', intervalDays: 60, warningDays: 21 },
  { code: 'GLA', name: 'Glasgow', intervalDays: 60, warningDays: 21 },
  { code: 'LHR', name: 'Heathrow', intervalDays: 60, warningDays: 21 },
  { code: 'LBA', name: 'Leeds Bradford', intervalDays: 60, warningDays: 21 },
  { code: 'LPL', name: 'Liverpool', intervalDays: 60, warningDays: 21 },
  { code: 'LCY', name: 'London City', intervalDays: 60, warningDays: 21 },
  { code: 'LTN', name: 'Luton', intervalDays: 60, warningDays: 21 },
  { code: 'MAN', name: 'Manchester', intervalDays: 60, warningDays: 21 },
  { code: 'NWI', name: 'Norwich', intervalDays: 60, warningDays: 21 },
  { code: 'PIK', name: 'Prestwick', intervalDays: 60, warningDays: 21 },
  { code: 'STN', name: 'Stansted', intervalDays: 60, warningDays: 21 },
];

/**
 * Demo roster: 20 FSEs. Region is "North" (north of England, Scotland, Northern Ireland)
 * or "South" (everywhere south of that, including the Midlands and Wales). Each FSE only holds
 * airport passes at airports in their own region, except as noted for South/LHR below.
 */
const FSE_ROSTER: Array<{ id: string; name: string; region: 'North' | 'South'; reg: string }> = [
  { id: 'fse-alice', name: 'Alice Carter', region: 'South', reg: 'AB24 FSE' },
  { id: 'fse-bob', name: 'Bob Singh', region: 'South', reg: 'CD24 FSE' },
  { id: 'fse-03', name: 'Callum Reid', region: 'North', reg: 'EF23 FSE' },
  { id: 'fse-04', name: 'Dina Kowalski', region: 'South', reg: 'GH24 FSE' },
  { id: 'fse-05', name: 'Ethan Wright', region: 'North', reg: 'JK23 FSE' },
  { id: 'fse-06', name: 'Fiona Gallagher', region: 'North', reg: 'LM24 FSE' },
  { id: 'fse-07', name: 'Gavin Hughes', region: 'South', reg: 'NO23 FSE' },
  { id: 'fse-08', name: 'Hannah Okafor', region: 'South', reg: 'PQ24 FSE' },
  { id: 'fse-09', name: 'Ian McAllister', region: 'North', reg: 'RS23 FSE' },
  { id: 'fse-10', name: 'Jade Thornton', region: 'South', reg: 'TU24 FSE' },
  { id: 'fse-11', name: 'Kieran Walsh', region: 'North', reg: 'VW23 FSE' },
  { id: 'fse-12', name: 'Lauren Bennett', region: 'South', reg: 'XY24 FSE' },
  { id: 'fse-13', name: 'Marcus Chen', region: 'South', reg: 'AA25 FSE' },
  { id: 'fse-14', name: 'Nadia Hussain', region: 'North', reg: 'BB24 FSE' },
  { id: 'fse-15', name: 'Owen Pritchard', region: 'South', reg: 'CC23 FSE' },
  { id: 'fse-16', name: 'Priya Nair', region: 'South', reg: 'DD24 FSE' },
  { id: 'fse-17', name: 'Quentin Brooks', region: 'South', reg: 'EE23 FSE' },
  { id: 'fse-18', name: 'Samir Patel', region: 'South', reg: 'GG23 FSE' },
  { id: 'fse-19', name: 'Tessa Doyle', region: 'North', reg: 'HH24 FSE' },
  { id: 'fse-20', name: 'Victoria Shaw', region: 'North', reg: 'KK24 FSE' },
];

/** Airports grouped by the region they serve. */
const NORTH_AIRPORT_CODES = ['MAN', 'LBA', 'LPL', 'EDI', 'GLA', 'PIK', 'BFS'];
const SOUTH_AIRPORT_CODES = ['LGW', 'STN', 'LTN', 'LCY', 'BRS', 'BHX', 'CWL', 'NWI'];
/** South FSEs without a Heathrow pass or van permit (the rest of the South hold both). */
const SOUTH_WITHOUT_LHR = new Set(['fse-17', 'fse-18']);

/**
 * Locations seeded from the built-in airport list. Admins can add and archive locations
 * later; this list is only the starting point (and the source for migrating older stores).
 */
export function buildDefaultLocations(updatedAt: string = new Date().toISOString()): SiteLocation[] {
  return AIRPORTS.map((a) => ({
    id: `loc-${a.code.toLowerCase()}`,
    code: a.code,
    name: a.name,
    region: NORTH_AIRPORT_CODES.includes(a.code) ? 'North' : 'South',
    kind: 'Airport' as const,
    isArchived: false,
    updatedAt,
    updatedBy: 'System',
  }));
}

export function buildDefaultTemplates(): TimerTemplate[] {
  return [
    ...AIRPORTS.map((a) => ({
      id: `tpl-${a.code.toLowerCase()}`,
      name: `${a.name} (${a.code}) Airside Pass`,
      category: 'Airport Pass' as const,
      airportCode: a.code,
      airportName: a.name,
      mode: 'Inactivity' as const,
      defaultIntervalDays: a.intervalDays,
      defaultWarningDays: a.warningDays,
      description: `Airside pass parks after ${a.intervalDays} days without an airside swipe (${a.warningDays}d warning).`,
    })),
    // Airside Permits & Security Clearance
    {
      id: 'tpl-airside-driving-permit',
      name: 'Airside Driving Permit (3-Year)',
      category: 'Airside Driving Permit',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 1095,
      defaultWarningDays: 60,
      description: '3-year airport airside driving permit, typically set from the airside pass issue date.',
    },
    {
      id: 'tpl-airside-van-pass',
      name: 'Airside Van Pass (1-Year)',
      category: 'Airside Van Pass',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 365,
      defaultWarningDays: 30,
      description: '1-year airside vehicle / van pass for a specific airport.',
    },
    {
      id: 'tpl-full-airport-id-expiry',
      name: 'Full Airport ID Pass Expiry (5-Year)',
      category: 'Security Clearance',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 1825,
      defaultWarningDays: 90,
      description: 'Physical airport ID card renewal, separate from the inactivity swipe window.',
    },
    {
      id: 'tpl-gsat',
      name: 'GSAT (General Security Awareness Training)',
      category: 'Security Clearance',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 1825,
      defaultWarningDays: 60,
      description: 'Mandatory 5-year UK CAA General Security Awareness Training refresher.',
    },
    {
      id: 'tpl-security-clearance',
      name: 'Security Clearance / CTC / SC / CRC',
      category: 'Security Clearance',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 1825,
      defaultWarningDays: 90,
      description: 'Background vetting and security clearance renewal.',
    },
    {
      id: 'tpl-airside-escort',
      name: 'Airside Escort / Authorised Signatory',
      category: 'Security Clearance',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 1095,
      defaultWarningDays: 60,
      description: 'Authority to escort visitors or contractors airside.',
    },
    {
      id: 'tpl-restricted-site-pass',
      name: 'Restricted Site Pass (Port / Rail / MOD)',
      category: 'Security Clearance',
      airportCode: null,
      airportName: null,
      mode: 'Inactivity',
      defaultIntervalDays: 60,
      defaultWarningDays: 21,
      description: 'Non-airport restricted site pass with inactivity window.',
    },
    // Vehicle & Fleet
    {
      id: 'tpl-van-mot',
      name: 'Van MOT',
      category: 'Vehicle',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 365,
      defaultWarningDays: 30,
      description: 'Annual service vehicle MOT inspection.',
    },
    {
      id: 'tpl-van-service',
      name: 'Van Service / Maintenance',
      category: 'Vehicle',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 365,
      defaultWarningDays: 30,
      description: 'Scheduled annual fleet vehicle servicing.',
    },
    {
      id: 'tpl-dvla-licence-check',
      name: 'DVLA Driving Licence Check',
      category: 'Vehicle',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 365,
      defaultWarningDays: 30,
      description: 'Annual fleet compliance driving licence / endorsement check.',
    },
    {
      id: 'tpl-airside-vehicle-inspection',
      name: 'Airside Vehicle Inspection / Insurance',
      category: 'Vehicle',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 365,
      defaultWarningDays: 30,
      description: 'Annual airside vehicle safety, beacon, livery, and insurance renewal.',
    },
    {
      id: 'tpl-vehicle-tax-caz',
      name: 'Vehicle Tax (VED) / Clean Air Zone Pass',
      category: 'Vehicle',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 365,
      defaultWarningDays: 30,
      description: 'Annual road tax or emissions zone exemption renewal.',
    },
    // Health, Safety & Training
    {
      id: 'tpl-airside-safety',
      name: 'Airside Safety Training',
      category: 'Training',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 730,
      defaultWarningDays: 45,
      description: 'Mandatory biennial airside safety refresher.',
    },
    {
      id: 'tpl-first-aid',
      name: 'First Aid at Work',
      category: 'Training',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 1095,
      defaultWarningDays: 60,
      description: '3-year First Aid at Work certification.',
    },
    {
      id: 'tpl-manual-handling',
      name: 'Manual Handling Refresher',
      category: 'Training',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 1095,
      defaultWarningDays: 45,
      description: 'Safe lifting and moving of field equipment.',
    },
    {
      id: 'tpl-working-at-height',
      name: 'Working at Height / IPAF / PASMA',
      category: 'Training',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 1825,
      defaultWarningDays: 60,
      description: 'Ladders, scaffolds, or MEWP operator certification.',
    },
    {
      id: 'tpl-asbestos-awareness',
      name: 'Asbestos Awareness',
      category: 'Training',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 365,
      defaultWarningDays: 30,
      description: 'Annual UKATA asbestos awareness refresher.',
    },
    {
      id: 'tpl-electrical-safety',
      name: 'Electrical Safety / 18th Edition',
      category: 'Training',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 1825,
      defaultWarningDays: 60,
      description: 'Electrical safety and competency certification.',
    },
    {
      id: 'tpl-oem-certification',
      name: 'OEM / Specialist Equipment Certification',
      category: 'Training',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 730,
      defaultWarningDays: 45,
      description: 'Vendor-specific maintenance or safety accreditation.',
    },
    {
      id: 'tpl-occupational-health',
      name: 'Occupational Health / Medical Fitness',
      category: 'Training',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 1095,
      defaultWarningDays: 60,
      description: 'Hearing, vision, or airside driving medical clearance.',
    },
    // Tools, Calibration & Van Kit
    {
      id: 'tpl-test-equipment-calibration',
      name: 'Test Equipment Calibration',
      category: 'Tools & Calibration',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 365,
      defaultWarningDays: 30,
      description: 'Annual calibration for multimeters, torque wrenches, meters, or diagnostic kits.',
    },
    {
      id: 'tpl-pat-testing',
      name: 'PAT Testing (Portable Tools & Chargers)',
      category: 'Tools & Calibration',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 365,
      defaultWarningDays: 30,
      description: 'Annual portable appliance testing for FSE tools and chargers.',
    },
    {
      id: 'tpl-van-safety-kit',
      name: 'Van Safety Kit (Extinguisher / First Aid / LOLER)',
      category: 'Tools & Calibration',
      airportCode: null,
      airportName: null,
      mode: 'FixedExpiry',
      defaultIntervalDays: 365,
      defaultWarningDays: 30,
      description: 'Inspection and expiry tracking for van fire extinguisher, first aid kit, and lifting gear.',
    },
  ];
}

export function buildSeedStore(today: string = todayIso()): StoreData {
  const users: UserProfile[] = FSE_ROSTER.map((f) => ({
    id: f.id,
    name: f.name,
    email: `${f.id}@example.test`,
    region: f.region,
  }));

  const templates: TimerTemplate[] = buildDefaultTemplates();
  const locations: SiteLocation[] = buildDefaultLocations(`${today}T00:00:00.000Z`);

  const items: TrackerItem[] = [];
  const auditLog: ActivityLogEntry[] = [];
  let itemSeq = 1;
  let auditSeq = 1;

  const airportByCode = new Map(AIRPORTS.map((a) => [a.code, a]));
  const templateById = new Map(templates.map((t) => [t.id, t]));

  const addAirportPass = (
    fse: { id: string; name: string },
    airportCode: string,
    daysRemaining: number,
    options?: { notes?: string; backdatedByDays?: number }
  ) => {
    const airport = airportByCode.get(airportCode)!;
    const expiryDate = addDays(today, daysRemaining);
    const lastActivityDate = addDays(expiryDate, -airport.intervalDays);
    const id = `item-${String(itemSeq++).padStart(3, '0')}`;
    const loggedDate = options?.backdatedByDays
      ? addDays(lastActivityDate, options.backdatedByDays)
      : lastActivityDate;
    const loggedTimestamp = `${loggedDate}T09:15:00.000Z`;

    const item: TrackerItem = {
      id,
      title: `${airport.name} (${airport.code}) Airside Pass`,
      category: 'Airport Pass',
      airportCode: airport.code,
      airportName: airport.name,
      engineerId: fse.id,
      engineerName: fse.name,
      mode: 'Inactivity',
      intervalDays: airport.intervalDays,
      warningDays: airport.warningDays,
      lastActivityDate,
      expiryDate,
      notes: options?.notes ?? '',
      isArchived: false,
      updatedAt: loggedTimestamp,
      updatedBy: fse.name,
    };
    items.push(item);

    {
      const prevExpiry = addDays(expiryDate, -25);
      auditLog.push({
        id: `audit-${String(auditSeq++).padStart(4, '0')}`,
        trackerItemId: id,
        itemTitle: item.title,
        category: item.category,
        airportCode: item.airportCode,
        engineerId: fse.id,
        engineerName: fse.name,
        actionType: 'Visit',
        activityDate: lastActivityDate,
        loggedTimestamp,
        loggedById: fse.id,
        loggedByName: fse.name,
        previousExpiryDate: prevExpiry,
        newExpiryDate: expiryDate,
        notes: options?.backdatedByDays
          ? `Backdated routine callout swipe (${options.backdatedByDays}d after visit).`
          : 'Routine maintenance visit swipe.',
      });
    }
  };

  const COMPLIANCE_TEMPLATE_ID = {
    mot: 'tpl-van-mot',
    'van-service': 'tpl-van-service',
    dvla: 'tpl-dvla-licence-check',
    safety: 'tpl-airside-safety',
    firstaid: 'tpl-first-aid',
    asbestos: 'tpl-asbestos-awareness',
    'working-height': 'tpl-working-at-height',
    'full-airport-id': 'tpl-full-airport-id-expiry',
    gsat: 'tpl-gsat',
    clearance: 'tpl-security-clearance',
    'restricted-site': 'tpl-restricted-site-pass',
    calibration: 'tpl-test-equipment-calibration',
    pat: 'tpl-pat-testing',
    'safety-kit': 'tpl-van-safety-kit',
  } as const;

  type ComplianceKind = keyof typeof COMPLIANCE_TEMPLATE_ID;

  const addAirsidePermit = (
    fse: { id: string; name: string; reg: string },
    airportCode: string,
    kind: 'adp' | 'van-pass',
    daysRemaining: number,
    notes = ''
  ) => {
    const airport = airportByCode.get(airportCode)!;
    const tpl = templateById.get(
      kind === 'adp' ? 'tpl-airside-driving-permit' : 'tpl-airside-van-pass'
    )!;
    const id = `item-${String(itemSeq++).padStart(3, '0')}`;
    const expiryDate = addDays(today, daysRemaining);
    const intervalDays = tpl.defaultIntervalDays;
    const warningDays = tpl.defaultWarningDays;
    const lastActivityDate = addDays(expiryDate, -intervalDays);
    const loggedTimestamp = `${lastActivityDate}T11:30:00.000Z`;
    const title =
      kind === 'adp'
        ? `${airport.name} (${airport.code}) Airside Driving Permit`
        : `${airport.name} (${airport.code}) Airside Van Pass — ${fse.reg}`;

    const item: TrackerItem = {
      id,
      title,
      category: tpl.category,
      airportCode: airport.code,
      airportName: airport.name,
      engineerId: fse.id,
      engineerName: fse.name,
      mode: 'FixedExpiry',
      intervalDays,
      warningDays,
      lastActivityDate,
      expiryDate,
      notes,
      isArchived: false,
      updatedAt: loggedTimestamp,
      updatedBy: fse.name,
    };
    items.push(item);

    auditLog.push({
      id: `audit-${String(auditSeq++).padStart(4, '0')}`,
      trackerItemId: id,
      itemTitle: item.title,
      category: item.category,
      airportCode: item.airportCode,
      engineerId: fse.id,
      engineerName: fse.name,
      actionType: 'Renewal',
      activityDate: lastActivityDate,
      loggedTimestamp,
      loggedById: fse.id,
      loggedByName: fse.name,
      previousExpiryDate: addDays(lastActivityDate, -1),
      newExpiryDate: expiryDate,
      notes: `${title} issued.`,
    });
  };

  const addComplianceItem = (
    fse: { id: string; name: string; reg: string },
    kind: ComplianceKind,
    daysRemaining: number,
    notes = '',
    titleOverride?: string
  ) => {
    const id = `item-${String(itemSeq++).padStart(3, '0')}`;
    const expiryDate = addDays(today, daysRemaining);
    const tpl = templateById.get(COMPLIANCE_TEMPLATE_ID[kind])!;
    const title =
      titleOverride ??
      (kind === 'mot' || kind === 'van-service' ? `${tpl.name} — ${fse.reg}` : tpl.name);
    const intervalDays = tpl.defaultIntervalDays;
    const warningDays = tpl.defaultWarningDays;

    const lastActivityDate = addDays(expiryDate, -intervalDays);
    const loggedTimestamp = `${lastActivityDate}T14:00:00.000Z`;

    const item: TrackerItem = {
      id,
      title,
      category: tpl.category,
      airportCode: null,
      airportName: null,
      engineerId: fse.id,
      engineerName: fse.name,
      mode: tpl.mode,
      intervalDays,
      warningDays,
      lastActivityDate,
      expiryDate,
      notes,
      isArchived: false,
      updatedAt: loggedTimestamp,
      updatedBy: fse.name,
    };
    items.push(item);

    auditLog.push({
      id: `audit-${String(auditSeq++).padStart(4, '0')}`,
      trackerItemId: id,
      itemTitle: item.title,
      category: item.category,
      airportCode: null,
      engineerId: fse.id,
      engineerName: fse.name,
      actionType: tpl.mode === 'Inactivity' ? 'Visit' : 'Renewal',
      activityDate: lastActivityDate,
      loggedTimestamp,
      loggedById: fse.id,
      loggedByName: fse.name,
      previousExpiryDate: addDays(lastActivityDate, -1),
      newExpiryDate: expiryDate,
      notes: `${title} recorded.`,
    });
  };

  const addCustomTimer = (
    fse: { id: string; name: string },
    spec: {
      title: string;
      category: TrackerItem['category'];
      intervalDays: number;
      warningDays: number;
      daysRemaining: number;
      notes?: string;
    }
  ) => {
    const id = `item-${String(itemSeq++).padStart(3, '0')}`;
    const expiryDate = addDays(today, spec.daysRemaining);
    const lastActivityDate = addDays(expiryDate, -spec.intervalDays);
    const loggedTimestamp = `${lastActivityDate}T14:00:00.000Z`;

    const item: TrackerItem = {
      id,
      title: spec.title,
      category: spec.category,
      airportCode: null,
      airportName: null,
      engineerId: fse.id,
      engineerName: fse.name,
      mode: 'FixedExpiry',
      intervalDays: spec.intervalDays,
      warningDays: spec.warningDays,
      lastActivityDate,
      expiryDate,
      notes: spec.notes ?? '',
      isArchived: false,
      updatedAt: loggedTimestamp,
      updatedBy: fse.name,
    };
    items.push(item);

    auditLog.push({
      id: `audit-${String(auditSeq++).padStart(4, '0')}`,
      trackerItemId: id,
      itemTitle: item.title,
      category: item.category,
      airportCode: null,
      engineerId: fse.id,
      engineerName: fse.name,
      actionType: 'Renewal',
      activityDate: lastActivityDate,
      loggedTimestamp,
      loggedById: fse.id,
      loggedByName: fse.name,
      previousExpiryDate: addDays(lastActivityDate, -1),
      newExpiryDate: expiryDate,
      notes: `${spec.title} recorded.`,
    });
  };

  // Curated showcase for Alice Carter (fse-alice): 26 timers across all 8 categories and all 6 urgency tiers
  const alice = FSE_ROSTER[0];
  // Airport Passes (9)
  addAirportPass(alice, 'LHR', 16, { notes: 'Terminal 5 baggage hall coverage' });
  addAirportPass(alice, 'LGW', 8, { notes: 'South Terminal primary', backdatedByDays: 2 });
  addAirportPass(alice, 'STN', 2, { notes: 'Needs swipe visit this week' });
  addAirportPass(alice, 'BHX', 0, { notes: 'Parks tonight if not swiped today' });
  addAirportPass(alice, 'CWL', -8, { notes: 'Parked while on annual leave — contact Pass Dept' });
  addAirportPass(alice, 'BRS', 48);
  addAirportPass(alice, 'LCY', 34, { notes: 'Docklands regional callout cover' });
  addAirportPass(alice, 'LTN', 4, { notes: 'Quick airside swipe required before weekend' });
  // Airside Driving Permits (2)
  addAirsidePermit(alice, 'LGW', 'adp', 42, 'Apron & perimeter road permit — book refresher');
  addAirsidePermit(alice, 'BRS', 'adp', 610, 'Full airside apron driving permit');
  // Airside Van Passes (2)
  addAirsidePermit(alice, 'BHX', 'van-pass', 10, 'Vehicle permit renewal submitted to airport');
  addAirsidePermit(alice, 'STN', 'van-pass', 145, 'Includes airside beacon & livery sign-off');
  // Vehicle (3)
  addComplianceItem(alice, 'mot', 11, 'Booked at local depot');
  addComplianceItem(alice, 'van-service', -2, 'Overdue 60k service — awaiting fleet garage slot');
  addComplianceItem(alice, 'dvla', 25, 'Annual fleet share-code check');
  // Training (3)
  addComplianceItem(alice, 'safety', 220);
  addComplianceItem(alice, 'firstaid', 5, '3-day refresher course booked next week');
  addComplianceItem(alice, 'working-height', 490, 'IPAF 3a/3b mobile scissor & boom lift');
  // Security Clearance (4)
  addComplianceItem(alice, 'gsat', 340, 'CAA certificate on file');
  addComplianceItem(
    alice,
    'full-airport-id',
    72,
    'Physical Heathrow ID card renewal paperwork due',
    'Full Airport ID Pass Expiry (5-Year) — LHR'
  );
  addComplianceItem(alice, 'clearance', 980, 'SC vetting active');
  addComplianceItem(alice, 'restricted-site', 26, 'Port of Dover security gate pass');
  // Tools & Calibration (2)
  addComplianceItem(alice, 'calibration', 19, 'Fluke multimeter & survey kit due next month');
  addComplianceItem(alice, 'pat', 0, 'Portable drill chargers & inverter due today');
  // Other (1)
  addCustomTimer(alice, {
    title: 'CSCS / Site Safety Card',
    category: 'Other',
    intervalDays: 1825,
    warningDays: 60,
    daysRemaining: 185,
    notes: 'Gold skilled worker card for contractor sites',
  });

  // Curated passes for Bob Singh (fse-bob) including Expired MOT & a Parked Norwich pass
  const bob = FSE_ROSTER[1];
  addAirportPass(bob, 'BHX', 38);
  addAirportPass(bob, 'LHR', 6);
  addAirportPass(bob, 'LGW', 25);
  addAirportPass(bob, 'NWI', -4, { notes: '60-day Norwich window elapsed' });
  addAirsidePermit(bob, 'LHR', 'van-pass', 200, 'Heathrow van permit renewed');
  addComplianceItem(bob, 'mot', -5, 'MOT overdue — van off road until retest');
  addComplianceItem(bob, 'firstaid', 55);
  addComplianceItem(bob, 'clearance', 75, 'CTC renewal paperwork submitted');
  addComplianceItem(bob, 'pat', 14, 'Power tools and van chargers');

  // Deterministic realistic distribution across the remaining FSEs.
  // North FSEs hold passes only at northern airports; South FSEs hold passes at southern
  // airports and, apart from SOUTH_WITHOUT_LHR, a Heathrow pass and Heathrow van permit.
  const dayOffsets = [45, 32, 24, 18, 13, 10, 6, 4, 2, 1, 0, -3, -11, 52, 28, 16, 9, 5, 3, -6];
  const extraKinds: ComplianceKind[] = [
    'gsat',
    'calibration',
    'van-service',
    'clearance',
    'pat',
    'asbestos',
    'safety-kit',
    'working-height',
  ];

  for (let idx = 2; idx < FSE_ROSTER.length; idx++) {
    const fse = FSE_ROSTER[idx];
    const isNorth = fse.region === 'North';
    const pool = isNorth ? NORTH_AIRPORT_CODES : SOUTH_AIRPORT_CODES;
    const startAirport = (idx * 3) % pool.length;
    const passCount = isNorth ? 3 + (idx % 2) : 2 + (idx % 2); // South adds Heathrow on top

    for (let p = 0; p < passCount; p++) {
      const airport = airportByCode.get(pool[(startAirport + p * 2) % pool.length])!;
      let offset = dayOffsets[(idx * 5 + p * 3) % dayOffsets.length];
      // Clamp offset so a short window never starts with more days remaining than it allows
      if (offset >= airport.intervalDays) {
        offset = airport.intervalDays - 3;
      }
      addAirportPass(fse, airport.code, offset, {
        backdatedByDays: (idx + p) % 7 === 0 ? 3 : undefined,
      });
    }

    if (!isNorth && !SOUTH_WITHOUT_LHR.has(fse.id)) {
      addAirportPass(fse, 'LHR', 10 + ((idx * 7) % 40));
      addAirsidePermit(fse, 'LHR', 'van-pass', 60 + ((idx * 37) % 280), 'Heathrow van permit');
    }

    // Every FSE has a Van MOT, plus alternating Airside Safety / First Aid
    const motOffset = idx % 9 === 0 ? -2 : idx % 5 === 0 ? 12 : 45 + ((idx * 17) % 280);
    addComplianceItem(fse, 'mot', motOffset);
    if (idx % 2 === 0) {
      addComplianceItem(fse, 'safety', idx % 8 === 0 ? 20 : 120 + ((idx * 23) % 450));
    } else {
      addComplianceItem(fse, 'firstaid', idx % 7 === 0 ? 15 : 180 + ((idx * 31) % 600));
    }

    // Sample new domains (Security Clearance, Tools & Calibration, Fleet, Training)
    const extraKind = extraKinds[idx % extraKinds.length];
    const extraOffset = idx % 10 === 0 ? -4 : idx % 4 === 0 ? 18 : 65 + ((idx * 29) % 240);
    addComplianceItem(fse, extraKind, extraOffset);
  }

  // Sort auditLog newest first
  auditLog.sort((a, b) => b.loggedTimestamp.localeCompare(a.loggedTimestamp));

  return { users, templates, items, auditLog, locations, locationLog: [], templateLog: [] };
}

// CLI execution: `tsx server/seed.ts --reset`
const isDirectCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === 'string' &&
  /(?:^|[\\/])seed\.ts$/.test(process.argv[1]);

if (isDirectCli && process.argv.includes('--reset')) {
  void (async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const targetPath = path.resolve(process.cwd(), 'server/data/store.json');
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    const data = buildSeedStore();
    const tmpPath = `${targetPath}.tmp.${process.pid}`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, targetPath);
    console.log(
      `Seeded ${targetPath}: ${data.users.length} users, ${data.templates.length} templates, ${data.items.length} timers, ${data.auditLog.length} audit entries.`
    );
  })();
}
