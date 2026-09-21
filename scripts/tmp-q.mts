import postgres from "postgres";
process.loadEnvFile?.();
const c = postgres(process.env.DATABASE_URL!);
const r = await c`select conname from pg_constraint where conrelid='customers'::regclass or conname='customers_phone_uq'`;
console.log(r.map(x=>x.conname).join(","));
await c.end();
