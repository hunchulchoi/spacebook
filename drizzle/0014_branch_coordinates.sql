ALTER TABLE "branches" ADD COLUMN IF NOT EXISTS "latitude" double precision;
ALTER TABLE "branches" ADD COLUMN IF NOT EXISTS "longitude" double precision;

-- Backfill legacy branch names to Korean names and standard Seoul coordinates without overwriting custom addresses
UPDATE "branches"
SET "name" = '강남점',
    "address" = CASE WHEN "address" IS NULL OR "address" IN ('', '레거시 이관') THEN '서울 강남구 테헤란로 1' ELSE "address" END,
    "latitude" = COALESCE("latitude", 37.497952),
    "longitude" = COALESCE("longitude", 127.027619)
WHERE "name" = 'spacebook-seed-gangnam' OR "name" = 'legacy-gangnam';

UPDATE "branches"
SET "name" = '역삼점',
    "address" = CASE WHEN "address" IS NULL OR "address" IN ('', '레거시 이관') THEN '서울 강남구 테헤란로 152' ELSE "address" END,
    "latitude" = COALESCE("latitude", 37.500622),
    "longitude" = COALESCE("longitude", 127.036495)
WHERE "name" = 'legacy-yeoksam';

UPDATE "branches"
SET "name" = '잠실점',
    "address" = CASE WHEN "address" IS NULL OR "address" IN ('', '레거시 이관') THEN '서울 송파구 올림픽로 300' ELSE "address" END,
    "latitude" = COALESCE("latitude", 37.513261),
    "longitude" = COALESCE("longitude", 127.100134)
WHERE "name" = 'legacy-jamsil';

UPDATE "branches"
SET "name" = '홍대점',
    "address" = CASE WHEN "address" IS NULL OR "address" IN ('', '레거시 이관') THEN '서울 마포구 양화로 160' ELSE "address" END,
    "latitude" = COALESCE("latitude", 37.556826),
    "longitude" = COALESCE("longitude", 126.923788)
WHERE "name" = 'legacy-hongdae';

-- Ensure coordinates exist for Korean named branches
UPDATE "branches" SET "latitude" = 37.497952, "longitude" = 127.027619 WHERE "name" = '강남점' AND "latitude" IS NULL;
UPDATE "branches" SET "latitude" = 37.500622, "longitude" = 127.036495 WHERE "name" = '역삼점' AND "latitude" IS NULL;
UPDATE "branches" SET "latitude" = 37.513261, "longitude" = 127.100134 WHERE "name" = '잠실점' AND "latitude" IS NULL;
UPDATE "branches" SET "latitude" = 37.556826, "longitude" = 126.923788 WHERE "name" = '홍대점' AND "latitude" IS NULL;
