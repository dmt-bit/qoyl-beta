// Single switches for features that are parked, not deleted.
//
// Parked means: not promoted in the nav, dashboard or quick actions. The
// pages, API routes and database tables stay in place, so anyone with a
// direct link or an existing purchase can still reach them. Flip a flag
// back to true to bring the promotion back.

// Travel kit is off the booth path for now. People who already have a
// suitcase still see it on their dashboard and in their profile.
export const TRAVEL_PROMOTED = false;
