# Travel budget

Plan what a trip costs stop by stop, then track what you actually spend.

- **Plan:** a budget goal, stops in order, and the travel cost of each leg. Drag the circles on the route bar to move money, or fit every stop to the goal at once.
- **Split:** break a stop down by category, or into smaller stops with their own legs.
- **Spending:** log expenses by stop and category and compare them with the plan.
- **Any device:** edits save on the device first and then sync. There is no login; the devices button gives a private link (and QR code) that opens the same trips elsewhere.

## Development

```sh
npm install
npm run dev     # app only; shows "Saved on this device only" without the API
npm test
npm run build
```

To run the sync function locally, use `vercel dev` after `vercel link` and `vercel env pull`.

## How it's built

Vite and React, plus one Vercel Function, `api/sync.ts`. Each set of trips is one JSON file in a private Vercel Blob store, named by the hash of its random key. When two devices have both changed, the newest version of each trip wins and expenses are merged one by one (`shared/merge.ts`).
