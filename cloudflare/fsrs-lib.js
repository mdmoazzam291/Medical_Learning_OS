// The FSRS engine for the content Worker (ADR-178, owner 2026-11-27 "Add FSRS"): the same ts-fsrs
// version study-api pins (5.4.2, exact in package.json). Loaded lazily by content-worker.js so code
// paths without FSRS (Admin routes, the monitor, tests) never need the package.
import { fsrs, createEmptyCard, Rating } from 'ts-fsrs';
export const fsrsLib = { fsrs, createEmptyCard, Rating };
