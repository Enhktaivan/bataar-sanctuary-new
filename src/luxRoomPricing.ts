// Owner-approved 2026-10-21: 320,000 per person sharing (640,000 per two-person room).
// Owner-approved 2026-12-13: single occupancy lodging 480,000 (was the full 640,000 room charge).
export const luxRoomPricing = {
  accommodationPerPersonShared: 320000,
  accommodationPerRoom: 640000,
  accommodationSingleOccupancy: 480000,
  capacity: 2,
  mealsIncluded: false,
} as const;

// Camp-approved family room total per night, including three meals.
export const familyRoomPricing = {
  roomTotal: 650000,
  mealsIncluded: ['breakfast', 'lunch', 'dinner'],
} as const;
