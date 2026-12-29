import "dotenv/config";

// Point every DB client at the test database before any app code loads.
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) {
  throw new Error("TEST_DATABASE_URL is not set (see .env.example)");
}
if (!new URL(testUrl).pathname.endsWith("_test")) {
  throw new Error(`Refusing to run tests: TEST_DATABASE_URL must point at a *_test database, got ${testUrl}`);
}
process.env.DATABASE_URL = testUrl;

// Most tests use 2026 dates; start-month.test.ts checks the real start month.
process.env.FUND_START_MONTH = "2020-01";
