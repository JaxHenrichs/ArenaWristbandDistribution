import test from "node:test";
import assert from "node:assert/strict";
import {
  BANDS_PER_SUITE,
  ENTRANCES,
  FIRST_SUITE,
  MAX_OWNER_NAME_LENGTH,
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
} from "../inventory-core.mjs";

test("production initializer includes all 24 suites at zero", () => {
  const suites = createInitialSuites();
  assert.equal(Object.keys(suites).length, 24);
  assert.equal(FIRST_SUITE, 1);
  assert.equal(suiteIsSold(suites["1"]), false);
  assert.deepEqual(suites["1"], emptySuite());
  assert.deepEqual(suites["24"], emptySuite());
  assert.deepEqual(Object.keys(suites), Array.from({ length: 24 }, (_, index) => String(index + 1)));
});

test("suite updates reject over-capacity and negative counts", () => {
  const nearlyFull = { ...emptySuite(), isSold: true, ownerName: "Owner", entrance1: 23, entrance2: 1 };
  assert.equal(adjustEntrance(nearlyFull, "entrance3", 1), undefined);
  assert.equal(adjustEntrance(emptySuite(), "entrance1", -1), undefined);
  const notSold = { ...emptySuite(), entrance1: 1 };
  assert.equal(adjustEntrance(notSold, "entrance1", 1), undefined);
  assert.equal(adjustEntrance(notSold, "entrance1", -1).entrance1, 0);
});

test("parallel simulated devices cannot distribute more than one suite capacity", async () => {
  let sharedSuite = { ...emptySuite(), isSold: true, ownerName: "Owner" };
  let transactionTail = Promise.resolve();

  async function simulatedDeviceIssue(entrance) {
    const previousTransaction = transactionTail;
    let release;
    transactionTail = new Promise((resolve) => {
      release = resolve;
    });
    await previousTransaction;
    try {
      const next = adjustEntrance(sharedSuite, entrance, 1);
      if (!next) return false;
      sharedSuite = next;
      return true;
    } finally {
      release();
    }
  }

  const clients = Array.from({ length: 3 }, (_, clientIndex) =>
    Array.from({ length: 12 }, () => simulatedDeviceIssue(ENTRANCES[clientIndex]))
  ).flat();
  const results = await Promise.all(clients);
  assert.equal(results.filter(Boolean).length, BANDS_PER_SUITE);
  assert.equal(suiteTotal(sharedSuite), BANDS_PER_SUITE);
  assert.deepEqual(sharedSuite, {
    entrance1: 12,
    entrance2: 12,
    entrance3: 0,
    isSold: true,
    capacity: 24,
    ownerName: "Owner"
  });
  assert.equal(adjustEntrance(sharedSuite, "entrance3", 1), undefined);
});

test("main-screen distribution and undo update one entrance within allocation", () => {
  const counts = { ...emptySuite(), isSold: true, ownerName: "Owner", entrance1: 8, entrance2: 6, entrance3: 4 };
  assert.equal(adjustEntrance(counts, "entrance3", 7), undefined);
  assert.deepEqual(adjustEntrance(counts, "entrance3", 1), { ...counts, entrance3: 5 });
  assert.deepEqual(adjustEntrance(counts, "entrance2", -1), { ...counts, entrance2: 5 });
  assert.equal(adjustEntrance(counts, "entrance1", -9), undefined);
});

test("owner assignment marks a suite sold and removing it marks the suite not sold", () => {
  const suite = { ...emptySuite(), entrance1: 8, entrance2: 6, entrance3: 4 };
  const overLimit = setSuiteSettings(suite, {
    capacity: 10,
    ownerName: "Jordan Smith"
  });
  assert.equal(isValidSuite(overLimit), true);
  assert.equal(suiteTotal(overLimit), 18);
  assert.equal(adjustEntrance(overLimit, "entrance1", 1), undefined);
  assert.equal(adjustEntrance(overLimit, "entrance1", -1).entrance1, 7);

  const notSold = setSuiteSettings(overLimit, {
    capacity: 10,
    ownerName: ""
  });
  assert.equal(suiteIsSold(notSold), false);
  assert.equal(adjustEntrance(notSold, "entrance1", 1), undefined);
  assert.equal(adjustEntrance(notSold, "entrance1", -1).entrance1, 7);
});

test("owner names are limited to 80 characters and legacy notes are migrated", () => {
  const suite = emptySuite();
  assert.deepEqual(setSuiteSettings(suite, {
    capacity: 24,
    ownerName: "Jordan Smith"
  }), {
    entrance1: 0,
    entrance2: 0,
    entrance3: 0,
    isSold: true,
    capacity: 24,
    ownerName: "Jordan Smith"
  });
  assert.equal(setSuiteSettings(suite, {
    capacity: 24,
    ownerName: "x".repeat(MAX_OWNER_NAME_LENGTH + 1)
  }), undefined);
  const noOwner = setSuiteSettings(suite, { capacity: 24, ownerName: "   " });
  assert.equal(noOwner.ownerName, "");
  assert.equal(noOwner.isSold, false);
  const legacy = normalizeSuiteSettings({
    entrance1: 0,
    entrance2: 0,
    entrance3: 0,
    ownerNote: "Jordan Smith"
  });
  assert.equal(suiteCapacity(legacy), BANDS_PER_SUITE);
  assert.equal(suiteIsSold(legacy), true);
  assert.equal(suiteOwnerName(legacy), "Jordan Smith");
  assert.equal(Object.hasOwn(legacy, "ownerNote"), false);
});

test("owner assignment controls sale status and count increases", () => {
  const unassigned = emptySuite();
  assert.equal(adjustEntrance(unassigned, "entrance1", 1), undefined);
  assert.equal(suiteIsSold({ ...unassigned, isSold: true }), false);
  assert.equal(normalizeSuiteSettings({ ...unassigned, isSold: true }).isSold, false);
  assert.equal(suiteIsSold({ ...unassigned, ownerName: "Owner", isSold: false }), true);

  const assigned = setSuiteSettings(unassigned, {
    capacity: 24,
    ownerName: "  Jordan Smith  "
  });
  assert.equal(assigned.ownerName, "Jordan Smith");
  assert.equal(adjustEntrance(assigned, "entrance1", 1).entrance1, 1);
});

test("resetting a suite clears counts while keeping its sale settings", () => {
  assert.deepEqual(resetSuite({
    entrance1: 8,
    entrance2: 6,
    entrance3: 4,
    isSold: true,
    capacity: 10,
    ownerName: "Jordan Smith"
  }), {
    entrance1: 0,
    entrance2: 0,
    entrance3: 0,
    isSold: true,
    capacity: 10,
    ownerName: "Jordan Smith"
  });
  assert.deepEqual(resetSuite(null), emptySuite());
});
