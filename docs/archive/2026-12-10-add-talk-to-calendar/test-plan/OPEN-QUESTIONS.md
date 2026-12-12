# Open questions

Written 2026-12-10 by qa-planner. The owner answered Q1 to Q8 at Checkpoint 1 (2026-12-10), in "Owner decisions" in `docs/build/requirements.md`. The owner then answered Q9 through a revision of decision 6.

## Answered

| # | Question | Answer | Effect on the plan |
|---|---|---|---|
| Q1 | Can a confirmed talk have a blank title? | **Decision 8:** the title is always present. | No test needed. |
| Q2 | Can a confirmed talk have no end time? | **Decision 8:** the end time is always present and always after the start. | No test needed. |
| Q3 | After signing in from a file address, is the file delivered automatically? | **Decision 5:** no. After signing in, the person opens the talk and uses the control again. No redirect target is taken from the address. | AC-R2-1 checks that no file arrives after sign-in, that the sign-in address has no return target, and that an injected return target is ignored. |
| Q4 | What does the person see when the file can't be delivered from an open talk page? | **Decision 6:** the plain reply `Talk not found.`, with no extra UI. | ED-1 expects `Talk not found.`. Every 404 in AC-R2-2, AC-R2-3 and AC-R2-4 expects that same body. |
| Q5 | When the backend is down, is the sign-in page acceptable instead of 404? | **Decision 7:** either is acceptable, provided no talk details or internal error details are shown. | SEC-4 accepts either. |
| Q6 | Which web address goes in the notes on local and preview builds? | **Decision 9:** any address that opens the same talk page. | AC-R1-4 is unchanged. |
| Q7 | Is a whitespace-only address or city "blank"? | **Decision 9:** yes. | AC-R1-3 adds this case (masjid M3's address is three spaces). |
| Q8 | Should `/version.json` show `0.2.0`? | **Decision 9:** no, it shows the build id. | REL-4 checks the build id only. |
| Q9 | When a session has expired, is the answer the sign-in page (R2.1) or `Talk not found.` (decision 6)? | **Decision 6 (revised):** an expired or missing session counts as signed out. The person gets the sign-in page, no file and no talk details. | ED-1 step 3 expects the sign-in page. |

## Open

None.
