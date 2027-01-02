# Travel budget

Plan what a trip costs stop by stop, then track what you actually spend. It works on a computer and a phone, needs no account, and keeps working offline.

**Try it: https://traveltracker-ten.vercel.app** (choose "Try an example" to start with a filled-in trip).

![The plan for an example trip: money left, a route bar and the list of stops](docs/screenshots/plan.png)

| Calendar | A stop | Phone | Phone, dark |
| --- | --- | --- | --- |
| ![Stops as bars on a month calendar](docs/screenshots/calendar.png) | ![A stop with its small calendar and expenses](docs/screenshots/split.png) | ![Stops on a phone](docs/screenshots/phone-light.png) | ![A phone in the dark theme](docs/screenshots/phone-dark.png) |

## What you can do

**Plan**

- Set a budget goal and add stops in order, with dates and the travel cost of each leg, including the way home.
- Drag the knobs on the route bar to shift money between neighbours, or fit every stop to the goal at once.
- Drag a stop by its letter: onto another to move money between them, between two to reorder. The ≡ handle reorders too.
- Add a stop between two others with the + on that leg.
- See where you are on each day in the calendar. Drag a stop to move it (hold it first on a phone), drag its ends to change the stay, or tap two days to add one.
- Pick a stop's dates on one calendar, first day then last.
- Break a stop into smaller stops with their own legs, and split what's left of it by category.
- Duplicate a trip's plan to start the next one.

**Spend**

- Inside a stop, the buttons at the top go to the stop before or after.
- On a computer, stops are on the left and their expenses on the right. On a phone, swipe or use the bar at the bottom.
- Travel costs from the plan count as spent, so you don't enter them twice.
- Log expenses by stop and category, in any currency.
- Compare spending with the plan by stop and by category, and see what is left per day.
- Filter by category, day or text, and export the expenses as a spreadsheet (CSV).

**Also**

- Search trips, stops and actions with Ctrl+K or ⌘K.
- Light and dark themes, accent colors and optional sounds.
- Download a backup of everything, and restore it later.
- Undo for deletions and bigger changes.

## Using it on several devices

Edits are saved on the device first and then synced.

1. Open **Settings** and copy your private link, or show its QR code.
2. On the other device, open the link, or paste it into **Settings** (the only way in an app on the home screen).

The two devices' trips are combined, and both use the same link from then on. A device picks up changes when you open it or switch back to it. Expenses are merged one by one. If the *plan* of the same trip is changed on two devices before they sync, the later change wins.

**The link is the key.** Anyone who has it can see and change your trips, so don't post it. If you lose it and the browser's data is cleared, only a downloaded backup can bring your trips back.

To install on an iPhone, open the site in Safari, then Share > Add to Home Screen.

## Where the data lives

- On your device, in the browser's storage.
- Online, as one JSON file per set of trips in a private Vercel Blob store, named by a hash of the link's random key. It is not end-to-end encrypted.
- Exchange rates come from [Exchange Rate API](https://www.exchangerate-api.com); only the currency code is sent.

No trips or keys are stored in this repository.

## Development

```sh
npm install
npm run dev     # app only; shows "On this device only" without the API
npm test
npm run build
```

To run the sync function locally, use `vercel dev` after `vercel link` and `vercel env pull`. To host your own copy, import the repository into Vercel and connect a private Blob store.

## How it's built

Vite, React and TypeScript, plus one Vercel Function.

| Path | What's there |
| --- | --- |
| `src/` | The app |
| `shared/` | Data types and the merge rules, used by both app and server |
| `api/sync.ts` | Reads, merges and saves one set of trips |
| `public/sw.js` | Keeps the app opening without a connection |
| `tests/` | Unit tests for the money maths and merging |

The interface is [Liquid Glass](https://github.com/aspiforgreat/liquid-glass), loaded live from its `/v1/` address, so changes to the design library show up here by themselves. `src/styles.css` holds layout only, plus two parts the library has no component for: the route bar and the plan-against-spending bars. Change the look in the library, not here.
