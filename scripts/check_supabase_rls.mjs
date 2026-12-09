import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

if (!process.argv[2]) throw new Error("Pass a folder with @electric-sql/pglite installed.");
const localRequire = createRequire(join(resolve(process.argv[2]), "package.json"));
const { PGlite } = localRequire("@electric-sql/pglite");
const { pgcrypto } = localRequire("@electric-sql/pglite/contrib/pgcrypto");
const db = await PGlite.create({ extensions: { pgcrypto } });
const owner = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const first = "20000000-0000-4000-8000-000000000001";
const second = "20000000-0000-4000-8000-000000000002";
const delayed = "20000000-0000-4000-8000-000000000003";
const bucket = "eve-card-photos";
const photo = owner + "/" + "a".repeat(64) + ".jpg";
const otherPhoto = other + "/" + "b".repeat(64) + ".jpg";
const childA = "30000000-0000-4000-8000-000000000001";
const childB = "30000000-0000-4000-8000-000000000002";
const childPhoto = owner + "/" + childA + "/" + "d".repeat(64) + ".jpg";
const event = "insert into public.eve_device_events(owner_id,id,kind,local_day,created_at) values ($1,$2,'aac','2026-12-03',$3)";
const asUser = (id) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
const ids = async () => (await db.query("select id from public.eve_device_events order by id")).rows.map(({ id }) => id);

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
    grant usage on schema auth to anon, authenticated;
    create publication supabase_realtime;
    create schema storage;
    create table storage.buckets (
      id text primary key, name text not null, public boolean,
      file_size_limit bigint, allowed_mime_types text[]
    );
    create table storage.objects (
      bucket_id text references storage.buckets(id), name text, primary key(bucket_id,name)
    );
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated;
    grant select, insert, update, delete on storage.objects to anon, authenticated;
  `);
  const migrations = (await readdir("supabase/migrations")).filter((name) => name.endsWith(".sql")).sort();
  for (const migration of migrations) await db.exec(await readFile(join("supabase/migrations", migration), "utf8"));
  assert.deepEqual((await db.query("select tablename from pg_publication_tables where pubname='supabase_realtime'")).rows,
    [{ tablename: "eve_pilot_revisions" }]);
  const photoBucket = (await db.query("select public, file_size_limit, allowed_mime_types from storage.buckets where id=$1", [bucket])).rows[0];
  assert.equal(photoBucket.public, false);
  assert.equal(Number(photoBucket.file_size_limit), 200000);
  assert.deepEqual(photoBucket.allowed_mime_types, ["image/jpeg"]);
  await db.query("insert into auth.users(id) values ($1),($2)", [owner, other]);
  await db.query("insert into public.eve_pilot_accounts(owner_id,enabled) values ($1,true)", [owner]);
  await db.exec("set role authenticated");
  await asUser(owner);
  const store = "insert into storage.objects(bucket_id,name) values ($1,$2)";
  const setCards = "update public.eve_device_workspace set cards=$1::jsonb";
  const revisions = async () => (await db.query("select revision from public.eve_pilot_revisions")).rows.map((row) => Number(row.revision));
  await assert.rejects(db.query("insert into public.eve_pilot_accounts(owner_id,enabled) values ($1,true)", [other]), { code: "42501" });
  await assert.rejects(db.query(store, [bucket, otherPhoto]), { code: "42501" });
  await assert.rejects(db.query(store, [bucket, photo + "/../unexpected.jpg"]), { code: "42501" });
  await db.query("insert into public.eve_device_workspace(owner_id,cards) values ($1,$2::jsonb)",
    [owner, JSON.stringify([{ id: "legacy", photo: "data:image/jpeg;base64,old" }])]);
  assert.deepEqual(await revisions(), [1]);
  await assert.rejects(db.query(setCards, [JSON.stringify([{ photoPath: photo }])]), { code: "23514" });
  await db.query(store, [bucket, photo]);
  await db.query(setCards, [JSON.stringify([{ photoPath: photo }])]);
  await assert.rejects(db.query(setCards, [JSON.stringify([{ photoPath: otherPhoto }])]), { code: "23514" });
  assert.deepEqual(await revisions(), [2]);
  await asUser(other);
  assert.deepEqual(await revisions(), []);
  assert.deepEqual((await db.query("select name from storage.objects")).rows, []);
  await assert.rejects(db.query(store, [bucket, otherPhoto]), { code: "42501" });
  await asUser(owner);
  await db.query(event, [owner, first, 100]);
  await db.query(event + " on conflict(owner_id,id) do nothing", [owner, first, 100]);
  await db.query(event, [owner, second, 101]);
  await assert.rejects(db.query(event, [other, delayed, 100]), { code: "42501" });
  assert.deepEqual(await ids(), [first, second]);
  await asUser(other);
  assert.deepEqual(await ids(), []);
  await db.query(event, [other, first, 100]);
  await db.query("select public.eve_clear_device_history(100)");
  await asUser(owner);
  assert.deepEqual(await ids(), [first, second]);
  assert.deepEqual((await db.query("select owner_id from public.eve_device_history_deletions")).rows, []);
  await db.query("select public.eve_clear_device_history(100)");
  await db.query("select public.eve_clear_device_history(99)");
  await assert.rejects(db.query("select public.eve_clear_device_history(9999999999)"), { code: "22023" });
  await db.query(event, [owner, delayed, 100]);
  assert.deepEqual(await ids(), [second]);
  await assert.rejects(db.query("update public.eve_device_history_deletions set through=0"), { code: "42501" });
  const turn = `insert into public.eve_chat_turns(owner_id,id,session_id,created_at,changed_at,locale,child,eve,provider,audio)
    values ($1,$2,$3,now(),'2026-12-02T00:00:00Z','vi','Xin chào','Chào con','local','UklGRg==')`;
  await db.query(turn, [owner, first, second]);
  await db.query("insert into public.eve_chat_memories(owner_id,id,fact,changed_at) values ($1,$2,'mèo','2026-12-02T00:00:00Z')", [owner, first]);
  await asUser(other);
  assert.deepEqual((await db.query("select audio from public.eve_chat_turns")).rows, []);
  assert.deepEqual((await db.query("select fact from public.eve_chat_memories")).rows, []);
  await asUser(owner);
  await db.query("update public.eve_chat_turns set deleted=true, child='', eve='', audio=null, changed_at='2026-12-03T00:00:00Z'");
  await db.query("update public.eve_chat_memories set deleted=true, fact='', changed_at='2026-12-03T00:00:00Z'");
  await db.query("update public.eve_chat_turns set deleted=false, child='Stale', audio='UklGRg==', changed_at='2099-01-01T00:00:00Z'");
  await db.query("update public.eve_chat_memories set deleted=false, fact='Stale', changed_at='2099-01-01T00:00:00Z'");
  assert.deepEqual((await db.query("select deleted,child,eve,audio,has_audio from public.eve_chat_turns")).rows,
    [{ deleted: true, child: "", eve: "", audio: null, has_audio: false }]);
  assert.deepEqual((await db.query("select deleted,fact from public.eve_chat_memories")).rows, [{ deleted: true, fact: "" }]);
  assert.ok((await revisions())[0] >= 5);
  await db.exec("reset role");
  await db.query("update public.eve_pilot_accounts set enabled=false where owner_id=$1", [owner]);
  await db.exec("set role authenticated");
  await asUser(owner);
  assert.deepEqual(await revisions(), []);
  await assert.rejects(db.query(store, [bucket, owner + "/" + "c".repeat(64) + ".jpg"]), { code: "42501" });
  assert.deepEqual((await db.query("select name from storage.objects")).rows, [{ name: photo }]);
  await db.exec("reset role");
  await db.query("update public.eve_pilot_accounts set enabled=true where owner_id=$1", [owner]);
  await db.exec("set role authenticated");
  await asUser(owner);
  await db.query("select public.eve_put_child_profile($1,'Synthetic A'),public.eve_put_child_profile($2,'Synthetic B')", [childA, childB]);
  await db.query(store, [bucket, childPhoto]);
  const createWorkspace = "insert into public.eve_profile_workspace(profile_id,cards) values ($1,$2::jsonb)";
  await db.query(createWorkspace, [childA, JSON.stringify([{ photoPath: childPhoto }])]);
  await assert.rejects(db.query(createWorkspace, [childB, JSON.stringify([{ photoPath: childPhoto }])]), { code: "23514" });
  await db.query(createWorkspace, [childB, "[]"]);
  await db.query("insert into public.eve_profile_events(profile_id,id,kind,local_day,created_at) values"
    + "($1,$3,'aac',current_date::text,100),($2,$3,'practice',current_date::text,100)", [childA, childB, first]);
  await db.query("select public.eve_clear_profile_history($1,100)", [childB]);
  await db.query("insert into public.eve_profile_events(profile_id,id,kind,local_day,created_at) values"
    + "($1,$2,'practice',current_date::text,90)", [childB, delayed]);
  assert.deepEqual((await db.query("select profile_id from public.eve_profile_events")).rows, [{ profile_id: childA }]);
  await db.query("insert into public.eve_profile_turns(profile_id,id,session_id,created_at,changed_at,locale,child,eve,provider,audio)"
    + " values ($1,$2,$3,now(),now(),'vi','Synthetic text','Synthetic reply','local','UklGRg==')", [childA, first, second]);

  await asUser(other);
  await db.query("select public.eve_join_as_specialist()");
  await assert.rejects(db.query("select public.eve_shared_progress($1,$2)", [owner, childA]), { code: "42501" });
  await asUser(owner);
  await db.query("select public.eve_manage_specialist($1,$2,true)", [childA, other]);
  await asUser(other);
  const shared = (await db.query("select * from public.eve_shared_progress($1,$2)", [owner, childA])).rows;
  assert.equal(shared.length, 1);
  assert.equal(Number(shared[0].total), 1);
  assert.deepEqual(Object.keys(shared[0]).sort(), ["kind", "local_day", "total"]);
  await assert.rejects(db.query("select public.eve_shared_progress($1,$2)", [owner, childB]), { code: "42501" });
  for (const table of ["eve_profile_workspace", "eve_profile_turns", "eve_profile_events", "eve_pilot_revisions"]) {
    assert.deepEqual((await db.query(`select * from public.${table}`)).rows, []);
  }
  assert.deepEqual((await db.query("select name from storage.objects where name=$1", [childPhoto])).rows, []);
  await assert.rejects(db.query("select public.eve_manage_specialist($1,$2,true)", [childA, owner]), { code: "42501" });
  await db.query("select public.eve_submit_proposal($1,$2,'week','Title','Synthetic content')", [owner, childA]);
  const proposal = (await db.query("select id,status from public.eve_specialist_proposals")).rows[0];
  assert.equal(proposal.status, "pending");
  await assert.rejects(db.query("select public.eve_decide_proposal($1,true)", [proposal.id]), { code: "42501" });
  await assert.rejects(db.query("update public.eve_specialist_proposals set status='approved'"), { code: "42501" });
  await asUser(owner);
  await db.query("select public.eve_decide_proposal($1,true)", [proposal.id]);
  assert.equal((await db.query("select status from public.eve_specialist_proposals where id=$1", [proposal.id])).rows[0].status, "approved");
  await db.query("select public.eve_manage_specialist($1,$2,false)", [childA, other]);
  await asUser(other);
  await assert.rejects(db.query("select public.eve_shared_progress($1,$2)", [owner, childA]), { code: "42501" });
  assert.deepEqual((await db.query("select id from public.eve_specialist_proposals")).rows, []);
  await asUser(owner);
  await db.query("select public.eve_archive_child_profile($1)", [childA]);
  await assert.rejects(db.query("select public.eve_put_child_profile($1,'Replayed')", [childA]), { code: "42501" });
  await assert.rejects(db.query(createWorkspace, [childA, "[]"]), { code: "42501" });
  assert.deepEqual((await db.query("select profile_id from public.eve_profile_workspace")).rows, [{ profile_id: childB }]);
  assert.deepEqual((await db.query("select name from storage.objects where name=$1", [childPhoto])).rows, []);
  await db.exec("set role anon");
  await asUser("");
  await assert.rejects(db.query("select public.eve_clear_device_history(100)"), { code: "42501" });
  await assert.rejects(db.query("select * from public.eve_device_events"), { code: "42501" });
  assert.deepEqual((await db.query("select name from storage.objects")).rows, []);
  console.log(JSON.stringify({
    migrations: migrations.length, RLS: "pass", cross_owner_isolation: "pass",
    idempotent_insert_and_erase: "pass", stale_reupload: "rejected",
    future_cutoff: "rejected", chat_wav_and_memories_erased: "pass",
    private_photo_and_legacy_card: "pass", pilot_revocation: "pass", private_revision_publication: "pass",
    isolated_profiles_and_history: "pass", specialist_scope_review_revoke: "pass", archived_profile_no_replay: "pass",
  }));
} finally {
  await db.close();
}
