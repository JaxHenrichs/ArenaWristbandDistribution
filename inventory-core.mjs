export const FIRST_SUITE = 1;
export const SUITE_COUNT = 24;
export const BANDS_PER_SUITE = 24;
export const MAX_OWNER_NAME_LENGTH = 80;
export const ENTRANCES = ["entrance1", "entrance2", "entrance3"];

export function emptySuite() {
  return {
    entrance1: 0,
    entrance2: 0,
    entrance3: 0,
    isSold: false,
    capacity: BANDS_PER_SUITE,
    ownerName: ""
  };
}

export function createInitialSuites() {
  const suites = {};
  for (let offset = 0; offset < SUITE_COUNT; offset += 1) {
    suites[String(FIRST_SUITE + offset)] = emptySuite();
  }
  return suites;
}

export function suiteTotal(suite) {
  return ENTRANCES.reduce((total, entrance) => total + suite[entrance], 0);
}

export function suiteCapacity(suite) {
  return suite.capacity === undefined ? BANDS_PER_SUITE : suite.capacity;
}

export function suiteIsSold(suite) {
  return Boolean(suiteOwnerName(suite).trim());
}

export function suiteOwnerName(suite) {
  if (typeof suite.ownerName === "string") return suite.ownerName;
  return typeof suite.ownerNote === "string" ? suite.ownerNote : "";
}

export function isValidSuite(suite) {
  if (!suite) return false;
  const total = suiteTotal(suite);
  return Boolean(
    ENTRANCES.every((entrance) => Number.isSafeInteger(suite[entrance]) && suite[entrance] >= 0) &&
      Number.isSafeInteger(total) &&
      (suite.isSold === undefined || typeof suite.isSold === "boolean") &&
      (suite.capacity === undefined ||
        (Number.isSafeInteger(suite.capacity) && suite.capacity >= 0)) &&
      (suite.ownerName === undefined ||
        (typeof suite.ownerName === "string" && suite.ownerName.length <= MAX_OWNER_NAME_LENGTH)) &&
      (suite.ownerNote === undefined ||
        (typeof suite.ownerNote === "string" && suite.ownerNote.length <= MAX_OWNER_NAME_LENGTH))
  );
}

export function normalizeSuiteSettings(suite) {
  if (!isValidSuite(suite)) return undefined;
  const normalized = {
    ...suite,
    isSold: suiteIsSold(suite),
    capacity: suiteCapacity(suite),
    ownerName: suiteOwnerName(suite).trim()
  };
  delete normalized.ownerNote;
  return normalized;
}

export function adjustEntrance(current, entrance, delta) {
  const suite = current === null ? emptySuite() : current;
  if (!isValidSuite(suite) || !ENTRANCES.includes(entrance) || !Number.isInteger(delta)) {
    return undefined;
  }

  const nextCount = suite[entrance] + delta;
  const nextTotal = suiteTotal(suite) + delta;
  if (
    nextCount < 0 ||
    !Number.isSafeInteger(nextTotal) ||
    (delta > 0 &&
      (!suiteIsSold(suite) ||
        !suiteOwnerName(suite).trim() ||
        nextTotal > suiteCapacity(suite)))
  ) {
    return undefined;
  }
  return { ...suite, [entrance]: nextCount };
}

export function setSuiteSettings(current, settings) {
  const suite = current === null ? emptySuite() : current;
  const ownerName =
    settings && typeof settings.ownerName === "string" ? settings.ownerName.trim() : "";
  if (
    !isValidSuite(suite) ||
    !settings ||
    !Number.isSafeInteger(settings.capacity) ||
    settings.capacity < 0 ||
    typeof settings.ownerName !== "string" ||
    ownerName.length > MAX_OWNER_NAME_LENGTH
  ) {
    return undefined;
  }
  return normalizeSuiteSettings({
    ...suite,
    isSold: Boolean(ownerName),
    capacity: settings.capacity,
    ownerName
  });
}

export function resetSuite(current) {
  const suite = current === null ? emptySuite() : current;
  const normalized = normalizeSuiteSettings(suite);
  if (!normalized) return undefined;
  return { ...normalized, entrance1: 0, entrance2: 0, entrance3: 0 };
}
