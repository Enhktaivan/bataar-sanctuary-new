// Camp-approved standard room tariff, MNT per person per night.
export const standardRoomPricing = {
  accommodationShared: 140000,
  // Owner-approved 2026-12-13: single occupancy lodging 240,000 (was 280,000).
  accommodationSingle: 240000,
  breakfast: 40000,
  lunch: 45000,
  dinner: 45000,
  sharedTotal: 270000,
  singleTotal: 370000,
  staffAccommodation: 100000,
  staffMeal: 30000,
  staffTotal: 190000,
  usdReferenceRate: 3595.63,
  usdReferenceDate: '2026-09-30',
} as const;
