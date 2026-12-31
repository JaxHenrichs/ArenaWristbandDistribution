# Arena Wristband Tracker

A static, mobile-friendly wristband distribution app for Bloomington Arena suites 1–24. Suites 1–11 are on the north end; suites 12–24 are on the south end. The possible usher locations are North Wing Party Deck Entrance, South Wing Party Deck Entrance, and South Wing Elevator Entrance; select the entrance where you are stationed so distributions and counts are recorded there. The suite list defaults to sold suites only; turn off **Show sold suites only?** to show every suite. The count beside the checkbox shows the sold total when checked and the unsold total when unchecked. Tap the **Distributed** total to see the breakdown by location. Manager access opens the suite settings and event-data wipe controls in a dialog. In production, Firebase Realtime Database is the shared source of truth. Distributions, undos, and suite-setting updates use Realtime Database transactions; the wipe atomically deletes the complete event path. Counts are adjusted from the main screen using Distribute and Undo for your selected location. Owner assignment determines whether a suite is Sold; a blank owner means Not sold. Each suite has its own wristband allocation, with 24 as the default.

## Run a local demo

Open `index.html?demo=1` from a local static server, for example:

```sh
python -m http.server 8000
```

Then visit `http://localhost:8000/?demo=1`. Enter the page password `arena` (case-insensitive) to open the tracker. Demo mode has no Firebase connection, keeps its inventory in memory in that tab only, and resets when the tab reloads. The manager PIN is `101` until changed in `firebase-config.js`.

## Configure Firebase for production

1. Create a Firebase project at [Firebase Console](https://console.firebase.google.com/).
2. In **Project settings → General**, add a **Web app**. Copy its Firebase web configuration.
3. In `firebase-config.js`, replace the `YOUR_...` placeholders with the web app values, including the exact Realtime Database URL shown in Firebase Console. Keep the keys named `apiKey`, `authDomain`, `databaseURL`, `projectId`, and `appId`.
4. Change `PAGE_PASSWORD` and `MANAGER_PIN` in that file if you want different interface passwords. Avoid putting a personal or reused PIN there.
5. In **Build → Realtime Database**, create a database. Choose the database region before creating it; use that database's URL as `databaseURL`.
6. In the Realtime Database **Rules** tab, publish these rules:

```json
{
  "rules": {
    "events": {
      "bloomington-arena-wristbands": {
        ".read": true,
        ".write": true
      }
    }
  }
}
```

   These rules allow anyone to read and change data under this event path. Firebase does not validate counts, owners, or allocations; the app applies those limits during normal use, but direct database access bypasses them. Do not store sensitive data here.
7. Publish the contents of this repository to GitHub. In **Settings → Pages**, choose **Deploy from a branch**, select `main` and `/ (root)`, then save. Wait for the Pages URL to become available.
8. Open the published site on each usher device. Confirm the connection status says **Live**. The first connected client safely creates missing suite records with status Not sold, a default allocation of 24, and no owner assigned. Existing records are upgraded with these defaults while their location counts are preserved. Until a manager enters an owner name, the suite shows **Not sold**, contributes no active capacity, and cannot issue wristbands. Entering an owner automatically marks it Sold; there is no separate status control.

The database contains `/events/bloomington-arena-wristbands/suites/1` through `/24`. Each suite has integer `entrance1`, `entrance2`, and `entrance3` values: wristbands counted at an usher's location at North Wing Party Deck Entrance, South Wing Party Deck Entrance, and South Wing Elevator Entrance, respectively. It also stores `isSold`, `ownerName`, and `capacity`. Sale status is derived from the owner: a nonblank owner means Sold, while a blank owner means Not sold. Sold suites can issue bands up to their allocation; Not sold suites cannot issue bands, but their existing counts and allocation are retained. The capacity field is the total allocation, not the live remaining count, and only Sold suites contribute to event capacity. If an allocation is lowered below the number already distributed, the suite shows **Over limit** and blocks new issues until enough bands are undone from the main screen. Use the main-screen Distribute and Undo controls with the location selector set to where you are stationed to adjust individual counts. The manager panel edits the owner and allocation; clearing the owner marks the suite Not sold. **Wipe event data** asks for confirmation, then atomically deletes everything under `/events/bloomington-arena-wristbands`, including all suite counts, owner names, allocations, and suite records. Other database paths are untouched. The page shows blank suites after deletion; reload to recreate the empty suite records.

The Bloomington setup uses a separate event path from the previous numbered-suite setup. Existing data under `/events/arena-wristbands` is not migrated or changed automatically.

## Interface passwords and security limits

There are no usher accounts. The page password is requested every time the page loads and is case-insensitive; the manager PIN opens manager controls. Both only hide parts of the interface in the browser. `firebase-config.js` and both passwords are downloaded by every visitor, so neither password is authentication or database security. The rules above allow public access to this event's data and do not enforce roles or inventory limits. Anyone can call the public database API or edit the page. Do not store sensitive information here. For actual access control, Firebase Authentication plus role-based rules (or a trusted server) is required.

Firebase web config values are public identifiers, not server secrets. Never add a service-account key or other private credential to this static site.

## Verify behavior

Run the transaction-logic tests with Node.js 18 or newer:

```sh
node --test tests/inventory-core.test.mjs
```

The concurrent-client test simulates three issuing devices contending for one default-allocation suite, and verifies that exactly 24 updates can commit. This exercises the same pure transaction update logic used by Firebase, but is not a live Firebase Emulator test. For a live multi-device check after setup, open the deployed URL on two devices, select the location where each usher is stationed, distribute to the same suite, and confirm both screens converge to the same total. Test a Not sold suite, an allocation other than 24, an allocation reduction below its issued count, the Undo confirmation, and suite-setting updates in the manager panel.
