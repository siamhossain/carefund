# Practice exercise: reactivate a deactivated donor

**Goal:** an admin can bring back a donor who was deactivated (for example, they rejoined the group).
Today the Users page only lists them under "Rejected and deactivated" with no action.

This touches every layer of the app once, so it is good practice before larger changes.
Expect about 1–2 hours. Try it without looking at a solution; hints are at the bottom.

## Requirements

1. On **Users**, each deactivated donor gets a **Reactivate** form with a reason field.
2. Reactivation changes the status from `INACTIVE` to `ACTIVE`. Any other starting status is refused
   with a clear message.
3. It is recorded in the audit log as `USER_REACTIVATED`, with the reason and before/after status.
4. The donor's monthly amount stays what it was before deactivation.
5. **No backfill:** months the donor missed while inactive are not created. Their next obligation
   is the current month, created the next time a dashboard opens.
6. Only admins can do it (the guard-coverage test will check your action).
7. The donor can sign in again afterwards.

## Definition of done

- New tests in `tests/users.test.ts` for: success (status, audit row), refusing from the wrong
  state, and that missed months are not created.
- `npm test`, `npm run lint`, `npm run typecheck` and `npm run build` all pass.
- You clicked through it once in `npm run dev`: deactivate a donor, reactivate them, sign in as them.

## Where to work

| Layer | File |
| --- | --- |
| Service (rule + transaction + audit) | `src/server/services/users.ts` |
| Validation | `src/lib/validation/users.ts` (an existing schema may already fit) |
| Server Action | `src/server/actions/users.ts` |
| UI form | `src/app/admin/users/user-forms.tsx` and `page.tsx` |
| Tests | `tests/users.test.ts` |

## Hints (read only when stuck)

<details>
<summary>1. The service</summary>

Look at `transition()` in `users.ts`. A reactivation is one more call to it with
`from: "INACTIVE"`, `to: "ACTIVE"` and a new action name. You do not need to revoke sessions.
</details>

<details>
<summary>2. "No backfill" test</summary>

Create a donor approved months ago, generate one old month, deactivate, reactivate, then call
`generateMonth` for the current period and check that only the old month and the current month
exist. Generation already only creates the period you ask for.
</details>

<details>
<summary>3. Should <code>approvedAt</code> change?</summary>

Think about what `approvedAt` is used for in `generateMonth`. Leaving it alone is correct; write
down why in a comment.
</details>

<details>
<summary>4. The UI</summary>

Copy `DeactivateForm` in `user-forms.tsx`. The "closed" section in `page.tsx` renders rows with no
children today; pass the form for rows whose status is `INACTIVE`.
</details>
