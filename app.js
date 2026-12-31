import { MANAGER_PIN, PAGE_PASSWORD, firebaseConfig } from "./firebase-config.js";
import {
  ENTRANCES,
  FIRST_SUITE,
  MAX_OWNER_NAME_LENGTH,
  SUITE_COUNT,
  adjustEntrance,
  createInitialSuites,
  emptySuite,
  isValidSuite,
  normalizeSuiteSettings,
  resetSuite,
  setSuiteSettings,
  suiteCapacity,
  suiteIsSold,
  suiteOwnerName,
  suiteTotal
} from "./inventory-core.mjs";

const EVENT_ID = "bloomington-arena-wristbands";
const DEMO_MODE = new URLSearchParams(window.location.search).get("demo") === "1";
const suiteNumbers = Array.from({ length: SUITE_COUNT }, (_, index) => FIRST_SUITE + index);
const entranceLabels = {
  entrance1: "North Wing Party Deck Entrance",
  entrance2: "South Wing Party Deck Entrance",
  entrance3: "South Wing Elevator Entrance"
};
const entrancePromptLabels = {
  entrance1: "North Wing Party Deck",
  entrance2: "South Wing Party Deck",
  entrance3: "South Wing Elevator"
};

const elements = {
  appShell: document.querySelector("#app-shell"),
  pageAccessDialog: document.querySelector("#page-access-dialog"),
  pagePasswordError: document.querySelector("#page-password-error"),
  pagePasswordForm: document.querySelector("#page-password-form"),
  pagePasswordInput: document.querySelector("#page-password"),
  managerAccess: document.querySelector("#manager-access-button"),
  managerClose: document.querySelector("#manager-close-button"),
  managerControlsDialog: document.querySelector("#manager-controls-dialog"),
  managerPinDialog: document.querySelector("#manager-pin-dialog"),
  connection: document.querySelector("#connection-status"),
  distributedSummary: document.querySelector("#distributed-summary"),
  distributionClose: document.querySelector("#distribution-close-button"),
  distributionDialog: document.querySelector("#distribution-dialog"),
  demoNotice: document.querySelector("#demo-notice"),
  entranceSelect: document.querySelector("#entrance-select"),
  entranceTotals: document.querySelector("#entrance-totals"),
  inventoryError: document.querySelector("#inventory-error-notice"),
  modeBadge: document.querySelector("#mode-badge"),
  pinError: document.querySelector("#pin-error"),
  pinForm: document.querySelector("#pin-form"),
  pinInput: document.querySelector("#manager-pin"),
  resetButton: document.querySelector("#reset-button"),
  soldOnlyCheckbox: document.querySelector("#sold-only-checkbox"),
  suiteCountLabel: document.querySelector("#suite-count-label"),
  suiteEmptyState: document.querySelector("#suite-empty-state"),
  suiteGrid: document.querySelector("#suite-grid"),
  suiteSettingsCapacity: document.querySelector("#suite-settings-capacity"),
  suiteSettingsForm: document.querySelector("#suite-settings-form"),
  suiteSettingsOwner: document.querySelector("#suite-settings-owner"),
  suiteSettingsSubmit: document.querySelector("#suite-settings-submit"),
  suiteSettingsSuite: document.querySelector("#suite-settings-suite"),
  toastContainer: document.querySelector("#toast-container"),
  totalCapacity: document.querySelector("#total-capacity"),
  totalDistributed: document.querySelector("#total-distributed"),
  totalRemaining: document.querySelector("#total-remaining")
};

let inventory = createInitialSuites();
let connected = DEMO_MODE;
let databaseReady = DEMO_MODE;
let dataValid = true;
let globalBusy = false;
let managerOpen = false;
let appStarted = false;
const busySuites = new Set();

function displaySuite(suiteNumber) {
  const suite = inventory[String(suiteNumber)];
  return isValidSuite(suite) ? suite : emptySuite();
}

function render() {
  const suites = suiteNumbers.map(displaySuite);
  const totalDistributed = suites.reduce(
    (sum, suite) => sum + suiteTotal(suite),
    0
  );
  const totalCapacity = suites.reduce(
    (sum, suite) => sum + (suiteIsSold(suite) ? suiteCapacity(suite) : 0),
    0
  );
  const totalRemaining = suites.reduce(
    (sum, suite) =>
      sum + (suiteIsSold(suite) ? Math.max(0, suiteCapacity(suite) - suiteTotal(suite)) : 0),
    0
  );
  elements.inventoryError.hidden = dataValid;
  elements.totalCapacity.textContent = String(totalCapacity);
  elements.totalDistributed.textContent = String(totalDistributed);
  elements.totalRemaining.textContent = String(totalRemaining);
  renderSuites();
  renderManager();
  updateConnectionStatus();
}

function renderSuites() {
  const disabled = !canOperate();
  const soldOnly = elements.soldOnlyCheckbox.checked;
  const visibleSuiteNumbers = suiteNumbers.filter(
    (suiteNumber) => !soldOnly || suiteIsSold(displaySuite(suiteNumber))
  );
  const visibleSuiteCount = visibleSuiteNumbers.length;
  const soldSuiteCount = suiteNumbers.filter((suiteNumber) =>
    suiteIsSold(displaySuite(suiteNumber))
  ).length;
  const unsoldSuiteCount = SUITE_COUNT - soldSuiteCount;
  const formatSuiteCount = (count) => `${count} suite${count === 1 ? "" : "s"}`;
  elements.suiteCountLabel.textContent = soldOnly
    ? `${formatSuiteCount(soldSuiteCount)} sold`
    : `${formatSuiteCount(unsoldSuiteCount)} unsold`;
  elements.suiteEmptyState.hidden = !soldOnly || visibleSuiteCount > 0;
  elements.suiteGrid.replaceChildren(
    ...visibleSuiteNumbers.map((suiteNumber) => {
      const suite = displaySuite(suiteNumber);
      const total = suiteTotal(suite);
      const capacity = suiteCapacity(suite);
      const isSold = suiteIsSold(suite);
      const isOverLimit = isSold && total > capacity;
      const isFull = isSold && total >= capacity;
      const card = document.createElement("article");
      card.className = `suite-card${isSold ? "" : " is-not-sold"}${isOverLimit ? " is-over-limit" : isFull ? " is-full" : ""}`;

      const header = document.createElement("div");
      header.className = "suite-card-header";
      const title = document.createElement("h3");
      title.textContent = `Suite ${suiteNumber}`;
      header.append(title);
      const statusText = isOverLimit ? "OVER LIMIT" : isFull ? "FULL" : "";
      if (statusText) {
        const badge = document.createElement("span");
        badge.className = `suite-status-badge ${isOverLimit ? "over-limit" : "full"}`;
        badge.textContent = statusText;
        header.append(badge);
      }

      const count = document.createElement("strong");
      count.className = "suite-count";
      count.textContent = `${total}/${capacity}`;
      const ownerName = suiteOwnerName(suite).trim();
      const ownerLabel = document.createElement("p");
      ownerLabel.className = "suite-owner-name";
      ownerLabel.textContent = ownerName || "Not sold";
      ownerLabel.title = ownerName || "Not sold";

      const actions = document.createElement("div");
      actions.className = "suite-actions";
      const addButton = document.createElement("button");
      addButton.type = "button";
      addButton.className = "button button-primary add-button";
      addButton.disabled =
        disabled || !isSold || !ownerName || isFull || busySuites.has(suiteNumber);
      addButton.setAttribute(
        "aria-label",
        `Distribute wristband to suite ${suiteNumber} at ${entranceLabels[elements.entranceSelect.value]}`
      );
      addButton.textContent = "Distribute wristband";
      addButton.addEventListener("click", () => changeCount(suiteNumber, 1));
      const undoButton = document.createElement("button");
      undoButton.type = "button";
      undoButton.className = "button button-quiet undo-button";
      undoButton.disabled = disabled || suite[elements.entranceSelect.value] < 1 || busySuites.has(suiteNumber);
      undoButton.setAttribute(
        "aria-label",
        `Undo one wristband for suite ${suiteNumber} at ${entranceLabels[elements.entranceSelect.value]}`
      );
      undoButton.title = `Undo one wristband at ${entranceLabels[elements.entranceSelect.value]}`;
      const undoIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      undoIcon.setAttribute("class", "undo-icon");
      undoIcon.setAttribute("viewBox", "0 0 24 24");
      undoIcon.setAttribute("aria-hidden", "true");
      undoIcon.setAttribute("focusable", "false");
      const undoPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
      undoPath.setAttribute(
        "d",
        "M12.5 8c-2.65 0-5.05 1.03-6.89 2.7L2 7v9h9l-3.63-3.63C8.7 11.12 10.48 10.5 12.5 10.5c3.54 0 6.54 2.31 7.59 5.5l2.37-.78C21.08 11.04 17.15 8 12.5 8z"
      );
      undoIcon.append(undoPath);
      undoButton.append(undoIcon);
      undoButton.addEventListener("click", () => {
        const entrance = entrancePromptLabels[elements.entranceSelect.value];
        if (window.confirm(`Undo one wristband from Suite ${suiteNumber} at your location (${entrance})?`)) {
          changeCount(suiteNumber, -1);
        }
      });
      actions.append(addButton, undoButton);

      card.append(header, ownerLabel, count, actions);
      return card;
    })
  );
}

function renderManager() {
  const entranceTotals = Object.fromEntries(ENTRANCES.map((entrance) => [entrance, 0]));
  for (const suiteNumber of suiteNumbers) {
    const suite = displaySuite(suiteNumber);
    for (const entrance of ENTRANCES) entranceTotals[entrance] += suite[entrance];
  }
  elements.entranceTotals.replaceChildren(
    ...ENTRANCES.map((entrance) => {
      const item = document.createElement("div");
      item.className = "entrance-total";
      const label = document.createElement("span");
      label.textContent = `At ${entranceLabels[entrance]}`;
      const value = document.createElement("strong");
      value.textContent = String(entranceTotals[entrance]);
      item.append(label, value);
      return item;
    })
  );
  const canManage = canOperate() && managerOpen;
  elements.suiteSettingsSubmit.disabled = !canManage;
  elements.resetButton.disabled = !canManage;
}

function canOperate() {
  return connected && databaseReady && dataValid && !globalBusy;
}

function startApp() {
  if (appStarted) return;
  appStarted = true;
  elements.appShell.hidden = false;
  elements.pageAccessDialog.close();
  elements.modeBadge.hidden = !DEMO_MODE;
  elements.modeBadge.textContent = "DEMO";
  elements.demoNotice.hidden = !DEMO_MODE;
  render();
  if (!DEMO_MODE) connectFirebase();
}

function updateConnectionStatus() {
  let text;
  let statusClass;
  if (DEMO_MODE) {
    text = "Demo mode";
    statusClass = "demo";
  } else if (!connected) {
    text = "Offline";
    statusClass = "offline";
  } else if (!dataValid) {
    text = "Inventory error";
    statusClass = "error";
  } else if (!databaseReady) {
    text = "Syncing inventory…";
    statusClass = "connecting";
  } else {
    text = "Live";
    statusClass = "online";
  }
  elements.connection.className = `connection-status ${statusClass}`;
  elements.connection.lastChild.textContent = text;
  renderSuiteButtonsWhenStatusChanges();
}

function renderSuiteButtonsWhenStatusChanges() {
  const disabled = !canOperate();
  for (const button of elements.suiteGrid.querySelectorAll(".add-button, .undo-button")) {
    const card = button.closest(".suite-card");
    const suiteNumber = Number(card.querySelector("h3").textContent.replace("Suite ", ""));
    const suite = displaySuite(suiteNumber);
    const entrance = elements.entranceSelect.value;
    const canAdd =
      suiteIsSold(suite) &&
      Boolean(suiteOwnerName(suite).trim()) &&
      suiteTotal(suite) < suiteCapacity(suite);
    button.disabled =
      disabled ||
      busySuites.has(suiteNumber) ||
      (button.classList.contains("add-button")
        ? !canAdd
        : suite[entrance] < 1);
  }
}

function announce(message, isError = false) {
  const toast = document.createElement("div");
  toast.className = `toast${isError ? " is-error" : ""}`;
  toast.textContent = message;
  elements.toastContainer.append(toast);
  window.requestAnimationFrame(() => toast.classList.add("is-visible"));
  window.setTimeout(() => {
    toast.classList.remove("is-visible");
    toast.addEventListener("transitionend", () => toast.remove(), { once: true });
    window.setTimeout(() => toast.remove(), 200);
  }, 3000);
}

function reportError(message, error) {
  console.error(message, error);
  announce(message, true);
}

function suiteFromSnapshot(value) {
  if (value === null) return emptySuite();
  return value;
}

async function changeCount(suiteNumber, delta) {
  if (!canOperate() || busySuites.has(suiteNumber)) return;
  const currentSuite = displaySuite(suiteNumber);
  if (delta > 0 && !suiteOwnerName(currentSuite).trim()) {
    reportError(`Assign an owner to Suite ${suiteNumber} before distributing wristbands.`);
    return;
  }
  const entrance = elements.entranceSelect.value;
  busySuites.add(suiteNumber);
  render();
  try {
    if (DEMO_MODE) {
      const current = inventory[String(suiteNumber)] || emptySuite();
      const next = adjustEntrance(current, entrance, delta);
      if (!next) {
        throw new Error(
          delta > 0
            ? `Suite ${suiteNumber} has reached its wristband allocation.`
            : `There are no wristbands recorded at your location (${entranceLabels[entrance]}) in Suite ${suiteNumber} to undo.`
        );
      }
      inventory = { ...inventory, [String(suiteNumber)]: next };
    } else {
      const { ref, runTransaction } = await firebaseDatabaseApi();
      const suiteRef = ref(window.arenaDatabase, `events/${EVENT_ID}/suites/${suiteNumber}`);
      const result = await runTransaction(
        suiteRef,
        (current) => adjustEntrance(suiteFromSnapshot(current), entrance, delta),
        { applyLocally: false }
      );
      if (!result.committed) {
        const latestSuite = displaySuite(suiteNumber);
        throw new Error(
          delta > 0
            ? !suiteOwnerName(latestSuite).trim()
              ? `Assign an owner to Suite ${suiteNumber} before distributing wristbands.`
              : !suiteIsSold(latestSuite)
              ? `Suite ${suiteNumber} is not sold.`
              : `Suite ${suiteNumber} has reached its wristband allocation.`
            : `There are no wristbands recorded at your location (${entranceLabels[entrance]}) in suite ${suiteNumber} to undo.`
        );
      }
    }
    announce(
      delta > 0
        ? `Wristband distributed to Suite ${suiteNumber} at ${entranceLabels[entrance]}.`
        : `Undo recorded for Suite ${suiteNumber} at ${entranceLabels[entrance]}.`
    );
  } catch (error) {
    reportError(error.message || "Could not update this suite. Check the connection and try again.", error);
  } finally {
    await new Promise((resolve) => window.setTimeout(resolve, 250));
    busySuites.delete(suiteNumber);
    render();
  }
}

let firebaseApiPromise;
async function firebaseDatabaseApi() {
  if (!firebaseApiPromise) {
    firebaseApiPromise = Promise.all([
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js")
    ]).then(([appApi, databaseApi]) => ({ ...appApi, ...databaseApi }));
  }
  return firebaseApiPromise;
}

async function connectFirebase() {
  const incompleteConfig = Object.values(firebaseConfig).some(
    (value) => typeof value !== "string" || value.startsWith("YOUR_") || value.includes(".REGION.")
  );
  if (incompleteConfig) {
    connected = false;
    databaseReady = false;
    elements.connection.className = "connection-status error";
    elements.connection.lastChild.textContent = "Firebase not configured";
    announce("Add your Firebase web app settings in firebase-config.js.", true);
    return;
  }

  try {
    const [appApi, databaseApi] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js")
    ]);
    const firebaseApp = appApi.initializeApp(firebaseConfig);
    window.arenaDatabase = databaseApi.getDatabase(firebaseApp);
    const connectedRef = databaseApi.ref(window.arenaDatabase, ".info/connected");
    databaseApi.onValue(
      connectedRef,
      (snapshot) => {
        connected = snapshot.val() === true;
        if (connected && !databaseReady) initializeInventory(databaseApi);
        render();
      },
      (error) => reportError("Could not read Firebase connection status.", error)
    );
    const suitesRef = databaseApi.ref(window.arenaDatabase, `events/${EVENT_ID}/suites`);
    databaseApi.onValue(
      suitesRef,
      (snapshot) => {
        const value = snapshot.val();
        if (value === null) {
          inventory = createInitialSuites();
          dataValid = true;
        } else {
          inventory = value;
          dataValid = suiteNumbers.every((suiteNumber) => isValidSuite(value[String(suiteNumber)]));
        }
        render();
      },
      (error) => {
        dataValid = false;
        render();
        reportError("Could not read inventory from Firebase.", error);
      }
    );
  } catch (error) {
    connected = false;
    databaseReady = false;
    render();
    reportError("Firebase could not start. Check your configuration and network.", error);
  }
}

let initializing = false;
async function initializeInventory(databaseApi) {
  if (initializing || !connected) return;
  initializing = true;
  render();
  try {
    const results = await Promise.all(
      suiteNumbers.map((suiteNumber) =>
        databaseApi.runTransaction(
          databaseApi.ref(window.arenaDatabase, `events/${EVENT_ID}/suites/${suiteNumber}`),
          (current) => {
            if (current === null) return emptySuite();
            if (
              current.capacity !== undefined &&
              current.isSold !== undefined &&
              current.isSold === suiteIsSold(current) &&
              current.ownerName !== undefined &&
              current.ownerNote === undefined
            ) {
              return undefined;
            }
            return normalizeSuiteSettings(current);
          },
          { applyLocally: false }
        )
      )
    );
    if (results.some((result) => !result.committed && !result.snapshot.exists())) {
      throw new Error("Firebase did not initialize every suite.");
    }
    databaseReady = true;
    render();
  } catch (error) {
    databaseReady = false;
    render();
    reportError("Inventory initialization may be incomplete. Check your Realtime Database rules and reload.", error);
  } finally {
    initializing = false;
  }
}

function openManagerDialog() {
  if (!canOperate()) {
    announce("Manager access is unavailable until inventory is connected and valid.", true);
    return;
  }
  if (managerOpen) {
    elements.managerControlsDialog.showModal();
    return;
  }
  elements.pinError.textContent = "";
  elements.pinInput.value = "";
  elements.managerPinDialog.showModal();
  elements.pinInput.focus();
}

elements.managerAccess.addEventListener("click", openManagerDialog);
elements.managerClose.addEventListener("click", () => elements.managerControlsDialog.close());
elements.managerControlsDialog.addEventListener("close", () => {
  managerOpen = false;
  render();
});
elements.distributedSummary.addEventListener("click", () => elements.distributionDialog.showModal());
elements.distributionClose.addEventListener("click", () => elements.distributionDialog.close());
elements.pinForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (elements.pinInput.value !== MANAGER_PIN) {
    elements.pinError.textContent = "That PIN is not correct.";
    elements.pinInput.select();
    return;
  }
  managerOpen = true;
  elements.managerPinDialog.close();
  elements.managerControlsDialog.showModal();
  render();
});
document.querySelector("#pin-cancel").addEventListener("click", () => elements.managerPinDialog.close());
elements.entranceSelect.addEventListener("change", render);
elements.soldOnlyCheckbox.addEventListener("change", renderSuites);
elements.suiteSettingsSuite.addEventListener("change", loadSuiteSettings);
elements.pagePasswordForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (elements.pagePasswordInput.value.trim().toLowerCase() !== PAGE_PASSWORD.toLowerCase()) {
    elements.pagePasswordError.textContent = "That password is not correct.";
    elements.pagePasswordInput.select();
    return;
  }
  elements.pagePasswordError.textContent = "";
  startApp();
});

function loadSuiteSettings() {
  const suite = displaySuite(Number(elements.suiteSettingsSuite.value));
  elements.suiteSettingsCapacity.value = String(suiteCapacity(suite));
  elements.suiteSettingsOwner.value = suiteOwnerName(suite);
}

elements.suiteSettingsForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!canOperate() || !managerOpen) return;
  const suiteNumber = Number(elements.suiteSettingsSuite.value);
  const settings = {
    capacity: Number(elements.suiteSettingsCapacity.value),
    ownerName: elements.suiteSettingsOwner.value.trim()
  };
  if (
    !Number.isSafeInteger(settings.capacity) ||
    settings.capacity < 0 ||
    settings.ownerName.length > MAX_OWNER_NAME_LENGTH
  ) {
    announce(`Enter a whole-number allocation and keep the owner name to ${MAX_OWNER_NAME_LENGTH} characters or fewer.`, true);
    return;
  }
  globalBusy = true;
  render();
  try {
    if (DEMO_MODE) {
      const next = setSuiteSettings(inventory[String(suiteNumber)] || emptySuite(), settings);
      if (!next) throw new Error("These suite settings are not valid.");
      inventory = { ...inventory, [String(suiteNumber)]: next };
    } else {
      const { ref, runTransaction } = await firebaseDatabaseApi();
      const result = await runTransaction(
        ref(window.arenaDatabase, `events/${EVENT_ID}/suites/${suiteNumber}`),
        (current) => setSuiteSettings(suiteFromSnapshot(current), settings),
        { applyLocally: false }
      );
      if (!result.committed) throw new Error("Suite settings were not saved. Check the suite data and try again.");
    }
    announce(`Suite ${suiteNumber} settings saved.`);
  } catch (error) {
    reportError(error.message || "Could not save these suite settings.", error);
  } finally {
    globalBusy = false;
    render();
  }
});

elements.resetButton.addEventListener("click", async () => {
  if (!canOperate() || !managerOpen) return;
  const confirmed = window.confirm(
    `Are you sure you want to reset wristband counts for all ${SUITE_COUNT} suites to zero?\n\nThis cannot be undone. Suite owners and allocations will stay unchanged.`
  );
  if (!confirmed) return;
  globalBusy = true;
  render();
  try {
    if (DEMO_MODE) {
      inventory = Object.fromEntries(
        suiteNumbers.map((suiteNumber) => [
          String(suiteNumber),
          resetSuite(inventory[String(suiteNumber)] || emptySuite())
        ])
      );
    } else {
      const { ref, runTransaction } = await firebaseDatabaseApi();
      const results = await Promise.all(
        suiteNumbers.map((suiteNumber) =>
          runTransaction(
            ref(window.arenaDatabase, `events/${EVENT_ID}/suites/${suiteNumber}`),
            (current) => resetSuite(suiteFromSnapshot(current)),
            { applyLocally: false }
          )
        )
      );
      if (results.some((result) => !result.committed)) {
        throw new Error("Reset may be incomplete. Review the suite counts on the main screen before trying again.");
      }
    }
    announce("All wristband counts have been reset to zero.");
  } catch (error) {
    reportError(error.message || "Could not reset event inventory.", error);
  } finally {
    globalBusy = false;
    render();
  }
});

for (const suiteNumber of suiteNumbers) {
  const option = document.createElement("option");
  option.value = String(suiteNumber);
  option.textContent = `Suite ${suiteNumber}`;
  elements.suiteSettingsSuite.append(option);
}
loadSuiteSettings();

elements.pageAccessDialog.showModal();
elements.pagePasswordInput.focus();
