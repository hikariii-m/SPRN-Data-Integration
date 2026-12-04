import { describe, expect, it } from "vitest";
import { databaseUrlVariable, directDatabaseUrl } from "@/db/connect";
import { assertPreviewDatabaseIsNotProduction } from "@/db/previewGuard";

// Made-up hosts and placeholder credentials; no real connection string in the repo (house rule 7).
const PROD = "ep-prod-example.c-5.ap-southeast-1.aws.neon.tech";
const PREVIEW = "ep-preview-example.c-5.ap-southeast-1.aws.neon.tech";
const url = (host: string) => `postgresql://user:placeholder@${host}/neondb?sslmode=require`;

describe("the preview build's database guard", () => {
  it("lets a preview migrate and seed the preview branch", () => {
    expect(() => assertPreviewDatabaseIsNotProduction({ PRODUCTION_DB_HOST: PROD, PREVIEW_DATABASE_URL_UNPOOLED: url(PREVIEW) })).not.toThrow();
  });
  it("refuses production, pooled or direct, whatever the letter case", () => {
    expect(() => assertPreviewDatabaseIsNotProduction({ PRODUCTION_DB_HOST: PROD, PREVIEW_DATABASE_URL_UNPOOLED: url(PROD) })).toThrow(/points at the production database/);
    expect(() => assertPreviewDatabaseIsNotProduction({ PRODUCTION_DB_HOST: PROD, PREVIEW_DATABASE_URL_UNPOOLED: url(PROD.replace(".c-5", "-pooler.c-5")) })).toThrow(/production|pooler/);
    expect(() => assertPreviewDatabaseIsNotProduction({ PRODUCTION_DB_HOST: PROD.toUpperCase(), PREVIEW_DATABASE_URL_UNPOOLED: url(PROD) })).toThrow(/production/);
  });
  it("fails closed when it cannot tell", () => {
    expect(() => assertPreviewDatabaseIsNotProduction({ PREVIEW_DATABASE_URL_UNPOOLED: url(PREVIEW) })).toThrow(/set PRODUCTION_DB_HOST/);
    expect(() => assertPreviewDatabaseIsNotProduction({ PRODUCTION_DB_HOST: PROD })).toThrow(/not set/);
    expect(() => assertPreviewDatabaseIsNotProduction({ PRODUCTION_DB_HOST: PROD, PREVIEW_DATABASE_URL_UNPOOLED: "not a url" })).toThrow(/not a valid connection string/);
  });
  it("ignores DATABASE_URL_UNPOOLED, which the integration points at production for previews too", () => {
    expect(() => assertPreviewDatabaseIsNotProduction({ PRODUCTION_DB_HOST: PROD, DATABASE_URL_UNPOOLED: url(PREVIEW) })).toThrow(/PREVIEW_DATABASE_URL_UNPOOLED is not set/);
  });
  it("never repeats the connection string in its errors", () => {
    try {
      assertPreviewDatabaseIsNotProduction({ PRODUCTION_DB_HOST: PROD, PREVIEW_DATABASE_URL_UNPOOLED: url(PROD) });
    } catch (e) {
      expect(String(e)).not.toContain("placeholder");
    }
  });
});

describe("which database a deployment uses", () => {
  it("a preview reads only PREVIEW_DATABASE_URL_UNPOOLED; everything else DATABASE_URL_UNPOOLED", () => {
    expect(databaseUrlVariable({ VERCEL_ENV: "preview" })).toBe("PREVIEW_DATABASE_URL_UNPOOLED");
    expect(databaseUrlVariable({ VERCEL_ENV: "production" })).toBe("DATABASE_URL_UNPOOLED");
    expect(databaseUrlVariable({})).toBe("DATABASE_URL_UNPOOLED");
    const both = { DATABASE_URL_UNPOOLED: url(PROD), PREVIEW_DATABASE_URL_UNPOOLED: url(PREVIEW) };
    expect(directDatabaseUrl({ ...both, VERCEL_ENV: "preview" })).toContain(PREVIEW);
    expect(directDatabaseUrl({ ...both, VERCEL_ENV: "production" })).toContain(PROD);
    expect(() => directDatabaseUrl({ DATABASE_URL_UNPOOLED: url(PROD), VERCEL_ENV: "preview" })).toThrow(/PREVIEW_DATABASE_URL_UNPOOLED is not set/);
  });
});
