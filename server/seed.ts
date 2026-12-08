import { addDays, todayIso } from '../src/domain/statusEngine';
import type {
  ActivityLogEntry,
  TimerTemplate,
  TrackerItem,
  UserProfile,
} from '../src/types/tracker';

export interface StoreData {
  users: UserProfile[];
  templates: TimerTemplate[];
  items: TrackerItem[];
  auditLog: ActivityLogEntry[];
}

const AIRPORTS: Array<{
  code: string;
  name: string;
  intervalDays: number;
  warningDays: number;
  region: string;
}> = [
  { code: 'BFS', name: 'Belfast', intervalDays: 30, warningDays: 21, region: 'Northern Ireland' },
  { code: 'BHX', name: 'Birmingham', intervalDays: 60, warningDays: 21, region: 'Midlands' },
  { code: 'BRS', name: 'Bristol', intervalDays: 90, warningDays: 21, region: 'South West' },
  { code: 'CWL', name: 'Cardiff', intervalDays: 60, warningDays: 21, region: 'Wales' },
  { code: 'DBY', name: 'Derby', intervalDays: 60, warningDays: 21, region: 'Midlands' },
  { code: 'EDI', name: 'Edinburgh', intervalDays: 60, warningDays: 21, region: 'Scotland' },
  { code: 'LGW', name: 'Gatwick', intervalDays: 60, warningDays: 21, region: 'South East' },
  { code: 'GLA', name: 'Glasgow', intervalDays: 60, warningDays: 21, region: 'Scotland' },
  { code: 'LHR', name: 'Heathrow', intervalDays: 60, warningDays: 21, region: 'South East' },
  { code: 'LBA', name: 'Leeds Bradford', intervalDays: 60, warningDays: 21, region: 'Yorkshire' },
  { code: 'LPL', name: 'Liverpool', intervalDays: 60, warningDays: 21, region: 'North West' },
  { code: 'LCY', name: 'London City', intervalDays: 60, warningDays: 21, region: 'South East' },
  { code: 'LTN', name: 'Luton', intervalDays: 60, warningDays: 21, region: 'East Anglia' },
  { code: 'MAN', name: 'Manchester', intervalDays: 60, warningDays: 21, region: 'North West' },
  { code: 'NWI', name: 'Norwich', intervalDays: 60, warningDays: 21, region: 'East Anglia' },
  { code: 'PIK', name: 'Prestwick', intervalDays: 60, warningDays: 21, region: 'Scotland' },
  { code: 'RSY', name: 'Rosyth', intervalDays: 60, warningDays: 21, region: 'Scotland' },
  { code: 'STN', name: 'Stansted', intervalDays: 60, warningDays: 21, region: 'East Anglia' },
];

const FSE_ROSTER: Array<{ id: string; name: string; region: string; reg: string }> = [
  { id: 'fse-alice', name: 'Alice Carter', region: 'South East', reg: 'AB24 FSE' },
  { id: 'fse-bob', name: 'Bob Singh', region: 'Midlands', reg: 'CD24 FSE' },
  { id: 'fse-03', name: 'Callum Reid', region: 'Scotland', reg: 'EF23 FSE' },
  { id: 'fse-04', name: 'Dina Kowalski', region: 'South East', reg: 'GH24 FSE' },
  { id: 'fse-05', name: 'Ethan Wright', region: 'North West', reg: 'JK23 FSE' },
  { id: 'fse-06', name: 'Fiona Gallagher', region: 'Scotland', reg: 'LM24 FSE' },
  { id: 'fse-07', name: 'Gavin Hughes', region: 'South West', reg: 'NO23 FSE' },
  { id: 'fse-08', name: 'Hannah Okafor', region: 'South East', reg: 'PQ24 FSE' },
  { id: 'fse-09', name: 'Ian McAllister', region: 'Northern Ireland', reg: 'RS23 FSE' },
  { id: 'fse-10', name: 'Jade Thornton', region: 'Midlands', reg: 'TU24 FSE' },
  { id: 'fse-11', name: 'Kieran Walsh', region: 'North East', reg: 'VW23 FSE' },
  { id: 'fse-12', name: 'Lauren Bennett', region: 'East Anglia', reg: 'XY24 FSE' },
  { id: 'fse-13', name: 'Marcus Chen', region: 'South East', reg: 'AA25 FSE' },
  { id: 'fse-14', name: 'Nadia Hussain', region: 'North West', reg: 'BB24 FSE' },
  { id: 'fse-15', name: 'Owen Pritchard', region: 'South West', reg: 'CC23 FSE' },
  { id: 'fse-16', name: 'Priya Nair', region: 'Midlands', reg: 'DD24 FSE' },
  { id: 'fse-17', name: 'Quentin Brooks', region: 'South East', reg: 'EE23 FSE' },
  { id: 'fse-18', name: 'Rachel Morris', region: 'Scotland', reg: 'FF24 FSE' },
  { id: 'fse-19', name: 'Samir Patel', region: 'East Anglia', reg: 'GG23 FSE' },
  { id: 'fse-20', name: 'Tessa Doyle', region: 'Northern Ireland', reg: 'HH24 FSE' },
  { id: 'fse-21', name: 'Umar Farooq', region: 'North West', reg: 'JJ23 FSE' },
  { id: 'fse-22', name: 'Victoria Shaw', region: 'North East', reg: 'KK24 FSE' },
  { id: 'fse-23', name: 'Willie Fraser', region: 'Scotland', reg: 'LL23 FSE' },
  { id: 'fse-24', name: 'Xander Bell', region: 'South West', reg: 'MM24 FSE' },
  { id: 'fse-25', name: 'Yasmin Al-Mansoor', region: 'South East', reg: 'NN25 FSE' },
  { id: 'fse-26', name: 'Zackary Cole', region: 'Midlands', reg: 'PP23 FSE' },
  { id: 'fse-27', name: 'Amber Fletcher', region: 'North West', reg: 'QQ24 FSE' },
  { id: 'fse-28', name: 'Benji Osei', region: 'East Anglia', reg: 'RR23 FSE' },
  { id: 'fse-29', name: 'Chloe Maddox', region: 'North East', reg: 'SS24 FSE' },
  { id: 'fse-30', name: 'Declan Byrne', region: 'Northern Ireland', reg: 'TT23 FSE' },
];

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

  const items: TrackerItem[] = [];
  const auditLog: ActivityLogEntry[] = [];
  let itemSeq = 1;
  let auditSeq = 1;

  const airportByCode = new Map(AIRPORTS.map((a) => [a.code, a]));

  const addAirportPass = (
    fse: { id: string; name: string },
    airportCode: string,
    daysRemaining: number,
    options?: { notes?: string; backdatedByDays?: number; hadUnpark?: boolean }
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

    if (options?.hadUnpark) {
      const priorExpired = addDays(lastActivityDate, -12);
      auditLog.push({
        id: `audit-${String(auditSeq++).padStart(4, '0')}`,
        trackerItemId: id,
        itemTitle: item.title,
        category: item.category,
        airportCode: item.airportCode,
        engineerId: fse.id,
        engineerName: fse.name,
        actionType: 'Unpark',
        activityDate: lastActivityDate,
        loggedTimestamp,
        loggedById: fse.id,
        loggedByName: fse.name,
        previousExpiryDate: priorExpired,
        newExpiryDate: expiryDate,
        notes: 'Pass Dept arranged airport unpark; swiped airside at terminal gate.',
      });
    } else {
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

  type ComplianceKind =
    | 'mot'
    | 'van-service'
    | 'safety'
    | 'firstaid'
    | 'asbestos'
    | 'working-height'
    | 'gsat'
    | 'clearance'
    | 'calibration'
    | 'pat'
    | 'safety-kit';

  const addComplianceItem = (
    fse: { id: string; name: string; reg: string },
    kind: ComplianceKind,
    daysRemaining: number,
    notes = ''
  ) => {
    const id = `item-${String(itemSeq++).padStart(3, '0')}`;
    const expiryDate = addDays(today, daysRemaining);
    const specMap: Record<
      ComplianceKind,
      { title: string; category: TrackerItem['category']; intervalDays: number; warningDays: number }
    > = {
      mot: { title: `Van MOT — ${fse.reg}`, category: 'Vehicle', intervalDays: 365, warningDays: 30 },
      'van-service': {
        title: `Van Service / Maintenance — ${fse.reg}`,
        category: 'Vehicle',
        intervalDays: 365,
        warningDays: 30,
      },
      safety: { title: 'Airside Safety Training', category: 'Training', intervalDays: 730, warningDays: 45 },
      firstaid: { title: 'First Aid at Work', category: 'Training', intervalDays: 1095, warningDays: 60 },
      asbestos: { title: 'Asbestos Awareness', category: 'Training', intervalDays: 365, warningDays: 30 },
      'working-height': {
        title: 'Working at Height / IPAF / PASMA',
        category: 'Training',
        intervalDays: 1825,
        warningDays: 60,
      },
      gsat: {
        title: 'GSAT (General Security Awareness Training)',
        category: 'Security Clearance',
        intervalDays: 1825,
        warningDays: 60,
      },
      clearance: {
        title: 'Security Clearance / CTC / SC / CRC',
        category: 'Security Clearance',
        intervalDays: 1825,
        warningDays: 90,
      },
      calibration: {
        title: 'Test Equipment Calibration',
        category: 'Tools & Calibration',
        intervalDays: 365,
        warningDays: 30,
      },
      pat: {
        title: 'PAT Testing (Portable Tools & Chargers)',
        category: 'Tools & Calibration',
        intervalDays: 365,
        warningDays: 30,
      },
      'safety-kit': {
        title: 'Van Safety Kit (Extinguisher / First Aid / LOLER)',
        category: 'Tools & Calibration',
        intervalDays: 365,
        warningDays: 30,
      },
    };
    const spec = specMap[kind];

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

  // Curated passes for Alice Carter (fse-alice) showcasing all 6 urgency tiers
  const alice = FSE_ROSTER[0];
  addAirportPass(alice, 'LHR', 16, { notes: 'Terminal 5 baggage hall coverage' });
  addAirportPass(alice, 'LGW', 8, { notes: 'South Terminal primary', backdatedByDays: 2 });
  addAirportPass(alice, 'STN', 2, { notes: 'Needs swipe visit this week' });
  addAirportPass(alice, 'BHX', 0, { notes: 'Parks tonight if not swiped today' });
  addAirportPass(alice, 'MAN', -8, { notes: 'Parked while on annual leave — contact Pass Dept' });
  addAirportPass(alice, 'BRS', 48, { hadUnpark: true });
  addComplianceItem(alice, 'mot', 11, 'Booked at local depot');
  addComplianceItem(alice, 'safety', 220);
  addComplianceItem(alice, 'gsat', 340, 'CAA certificate on file');
  addComplianceItem(alice, 'calibration', 19, 'Fluke multimeter & survey kit due next month');

  // Curated passes for Bob Singh (fse-bob) including Expired MOT & Parked 30d BFS pass
  const bob = FSE_ROSTER[1];
  addAirportPass(bob, 'BHX', 38);
  addAirportPass(bob, 'LHR', 6);
  addAirportPass(bob, 'LGW', 25, { hadUnpark: true });
  addAirportPass(bob, 'BFS', -4, { notes: '30-day Belfast window elapsed' });
  addComplianceItem(bob, 'mot', -5, 'MOT overdue — van off road until retest');
  addComplianceItem(bob, 'firstaid', 55);
  addComplianceItem(bob, 'clearance', 75, 'CTC renewal paperwork submitted');
  addComplianceItem(bob, 'pat', 14, 'Power tools and van chargers');

  // Deterministic realistic distribution across the remaining 28 FSEs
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
    const passCount = 3 + (idx % 2); // 3 or 4 passes each
    const startAirport = (idx * 3) % AIRPORTS.length;

    for (let p = 0; p < passCount; p++) {
      const airport = AIRPORTS[(startAirport + p * 2) % AIRPORTS.length];
      let offset = dayOffsets[(idx * 5 + p * 3) % dayOffsets.length];
      // Clamp offset so 30d BFS doesn't get > 29d remaining
      if (offset >= airport.intervalDays) {
        offset = airport.intervalDays - 3;
      }
      addAirportPass(fse, airport.code, offset, {
        backdatedByDays: (idx + p) % 7 === 0 ? 3 : undefined,
        hadUnpark: (idx + p) % 11 === 0 && offset > 10,
      });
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

  return { users, templates, items, auditLog };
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
