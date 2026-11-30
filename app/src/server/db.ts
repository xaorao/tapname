import "server-only";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { env } from "./env";
import { ipKey } from "./ipkey";

/**
 * The product's own data: pages, passkey records, notes and logs. It holds no keys and no money;
 * everything about payments is read from the chain and only cached here.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS credentials (
  credential_id TEXT PRIMARY KEY,
  wallet        TEXT NOT NULL,
  pub_x         TEXT NOT NULL,
  pub_y         TEXT NOT NULL,
  label         TEXT NOT NULL DEFAULT '',
  created_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS credentials_wallet ON credentials(wallet);

CREATE TABLE IF NOT EXISTS challenges (
  challenge  TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS pages (
  handle       TEXT PRIMARY KEY,
  wallet       TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL DEFAULT '',
  bio          TEXT NOT NULL DEFAULT '',
  avatar       TEXT NOT NULL DEFAULT '',
  theme        TEXT NOT NULL DEFAULT 'ichigo',
  blocks       TEXT NOT NULL DEFAULT '[]',
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS notes (
  receipt_id INTEGER PRIMARY KEY,
  memo_hash  TEXT NOT NULL,
  body       TEXT NOT NULL,
  reply      TEXT NOT NULL DEFAULT '',
  hidden     INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS pending_notes (
  memo_hash  TEXT PRIMARY KEY,
  body       TEXT NOT NULL,
  private    INTEGER NOT NULL DEFAULT 0,
  anonymous  INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS requests (
  id         TEXT PRIMARY KEY,
  wallet     TEXT NOT NULL,
  cents      INTEGER NOT NULL,
  note       TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'open',
  receipt_id INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS requests_wallet ON requests(wallet, created_at);

CREATE TABLE IF NOT EXISTS trial_grants (
  wallet  TEXT PRIMARY KEY,
  ip      TEXT NOT NULL,
  amount  TEXT NOT NULL,
  tx_hash TEXT NOT NULL,
  at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS trial_grants_ip ON trial_grants(ip, at);

CREATE TABLE IF NOT EXISTS relay_log (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  sender   TEXT NOT NULL,
  ip       TEXT NOT NULL,
  kind     TEXT NOT NULL,
  tx_hash  TEXT,
  gas_cost TEXT,
  at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS relay_log_sender ON relay_log(sender, at);
CREATE INDEX IF NOT EXISTS relay_log_ip ON relay_log(ip, at);

CREATE TABLE IF NOT EXISTS receipts (
  id         INTEGER PRIMARY KEY,
  source     TEXT NOT NULL,
  payer      TEXT NOT NULL,
  payee      TEXT NOT NULL,
  token      TEXT NOT NULL,
  amount     TEXT NOT NULL,
  fee        TEXT NOT NULL,
  ref        TEXT NOT NULL,
  memo_hash  TEXT NOT NULL,
  time       INTEGER NOT NULL,
  block      INTEGER NOT NULL,
  tx_hash    TEXT NOT NULL,
  usd_cents  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS receipts_payee ON receipts(payee, id);
CREATE INDEX IF NOT EXISTS receipts_payer ON receipts(payer, id);

CREATE TABLE IF NOT EXISTS files (
  id         TEXT PRIMARY KEY,
  wallet     TEXT NOT NULL,
  name       TEXT NOT NULL,
  mime       TEXT NOT NULL,
  size       INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS files_wallet ON files(wallet);

CREATE TABLE IF NOT EXISTS deliverables (
  wallet   TEXT NOT NULL,
  block_id TEXT NOT NULL,
  kind     TEXT NOT NULL,
  file_id  TEXT,
  secret   TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (wallet, block_id)
);

CREATE TABLE IF NOT EXISTS license_keys (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  wallet     TEXT NOT NULL,
  block_id   TEXT NOT NULL,
  key        TEXT NOT NULL,
  buyer      TEXT,
  receipt_id INTEGER
);
CREATE INDEX IF NOT EXISTS license_keys_block ON license_keys(wallet, block_id, buyer);

CREATE TABLE IF NOT EXISTS codes (
  wallet     TEXT NOT NULL,
  code       TEXT NOT NULL,
  percent    INTEGER NOT NULL,
  block_id   TEXT NOT NULL DEFAULT '',
  max_uses   INTEGER NOT NULL DEFAULT 0,
  ends_at    INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (wallet, code)
);
CREATE TABLE IF NOT EXISTS redemptions (
  wallet     TEXT NOT NULL,
  code       TEXT NOT NULL,
  block_id   TEXT NOT NULL,
  buyer      TEXT NOT NULL,
  cents      INTEGER NOT NULL,
  used       INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (wallet, block_id, buyer)
);

CREATE TABLE IF NOT EXISTS orders (
  receipt_id INTEGER PRIMARY KEY,
  wallet     TEXT NOT NULL,
  block_id   TEXT NOT NULL,
  buyer      TEXT NOT NULL,
  name       TEXT NOT NULL,
  address    TEXT NOT NULL,
  country    TEXT NOT NULL,
  contact    TEXT NOT NULL DEFAULT '',
  shipped    INTEGER NOT NULL DEFAULT 0,
  tracking   TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_wallet ON orders(wallet, created_at);

CREATE TABLE IF NOT EXISTS trials (
  wallet     TEXT NOT NULL,
  block_id   TEXT NOT NULL,
  member     TEXT NOT NULL,
  until      INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (wallet, block_id, member)
);

CREATE TABLE IF NOT EXISTS deals (
  id         INTEGER PRIMARY KEY,
  buyer      TEXT NOT NULL,
  seller     TEXT NOT NULL,
  amount     TEXT NOT NULL,
  cancel_by  INTEGER NOT NULL,
  release_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  ref        TEXT NOT NULL,
  memo_hash  TEXT NOT NULL,
  state      TEXT NOT NULL,
  receipt_id INTEGER,
  opened_at  INTEGER NOT NULL,
  tx_hash    TEXT NOT NULL,
  usd_cents  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS deals_seller ON deals(seller, id);
CREATE INDEX IF NOT EXISTS deals_buyer ON deals(buyer, id);

CREATE TABLE IF NOT EXISTS deal_notes (
  deal_id     INTEGER PRIMARY KEY,
  memo_hash   TEXT NOT NULL,
  question    TEXT NOT NULL DEFAULT '',
  answer      TEXT NOT NULL DEFAULT '',
  answered_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS rsvps (
  wallet     TEXT NOT NULL,
  block_id   TEXT NOT NULL,
  guest      TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (wallet, block_id, guest)
);
CREATE TABLE IF NOT EXISTS checkins (
  wallet     TEXT NOT NULL,
  block_id   TEXT NOT NULL,
  guest      TEXT NOT NULL,
  at         INTEGER NOT NULL,
  PRIMARY KEY (wallet, block_id, guest)
);

CREATE TABLE IF NOT EXISTS stamp_exchanges (
  wallet     TEXT NOT NULL,
  block_id   TEXT NOT NULL,
  buyer      TEXT NOT NULL,
  n          INTEGER NOT NULL,
  at         INTEGER NOT NULL,
  PRIMARY KEY (wallet, block_id, buyer, n)
);

CREATE TABLE IF NOT EXISTS board_posts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  wallet     TEXT NOT NULL,
  block_id   TEXT NOT NULL,
  author     TEXT NOT NULL,
  body       TEXT NOT NULL,
  parent_id  INTEGER,
  pinned     INTEGER NOT NULL DEFAULT 0,
  removed    INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS board_posts_board ON board_posts (wallet, block_id, id);

CREATE TABLE IF NOT EXISTS gifts (
  receipt_id INTEGER PRIMARY KEY,
  wallet     TEXT NOT NULL,
  block_id   TEXT NOT NULL,
  giver      TEXT NOT NULL,
  recipient  TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS gifts_recipient ON gifts (recipient, wallet, block_id);

CREATE TABLE IF NOT EXISTS pack_bookings (
  wallet     TEXT NOT NULL,
  block_id   TEXT NOT NULL,
  slot       TEXT NOT NULL,
  buyer      TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (wallet, block_id, slot)
);

CREATE TABLE IF NOT EXISTS streams (
  id         INTEGER PRIMARY KEY,
  sender     TEXT NOT NULL,
  payee      TEXT NOT NULL,
  total      TEXT NOT NULL,
  paid       TEXT NOT NULL DEFAULT '0',
  start_at   INTEGER NOT NULL,
  end_at     INTEGER NOT NULL,
  stopped    INTEGER NOT NULL DEFAULT 0,
  ref        TEXT NOT NULL,
  tx_hash    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS streams_sender ON streams (sender, id);
CREATE INDEX IF NOT EXISTS streams_payee ON streams (payee, id);

CREATE TABLE IF NOT EXISTS lessons (
  wallet    TEXT NOT NULL,
  block_id  TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  body      TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (wallet, block_id, lesson_id)
);

CREATE TABLE IF NOT EXISTS lesson_done (
  wallet    TEXT NOT NULL,
  block_id  TEXT NOT NULL,
  reader    TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  at        INTEGER NOT NULL,
  PRIMARY KEY (wallet, block_id, reader, lesson_id)
);

CREATE TABLE IF NOT EXISTS campaigns (
  id         INTEGER PRIMARY KEY,
  creator    TEXT NOT NULL,
  goal       TEXT NOT NULL,
  ends_at    INTEGER NOT NULL,
  ref        TEXT NOT NULL,
  cancelled  INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  tx_hash    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS campaigns_creator ON campaigns (creator, ref);

CREATE TABLE IF NOT EXISTS pledges (
  campaign_id INTEGER NOT NULL,
  backer      TEXT NOT NULL,
  amount      TEXT NOT NULL,
  state       TEXT NOT NULL DEFAULT 'open',
  receipt_id  INTEGER,
  PRIMARY KEY (campaign_id, backer)
);

CREATE TABLE IF NOT EXISTS webhooks (
  wallet     TEXT PRIMARY KEY,
  url        TEXT NOT NULL,
  secret     TEXT NOT NULL,
  cursor     INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  wallet      TEXT NOT NULL,
  receipt_id  INTEGER NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  done        INTEGER NOT NULL DEFAULT 0,
  last_status TEXT NOT NULL DEFAULT '',
  next_at     INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  UNIQUE (wallet, receipt_id)
);
CREATE INDEX IF NOT EXISTS webhook_due ON webhook_deliveries (done, next_at);

CREATE TABLE IF NOT EXISTS groups (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  secret     TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS group_members (
  group_id  TEXT NOT NULL,
  wallet    TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (group_id, wallet)
);
CREATE INDEX IF NOT EXISTS group_members_wallet ON group_members (wallet);

CREATE TABLE IF NOT EXISTS expenses (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id   TEXT NOT NULL,
  payer      TEXT NOT NULL,
  cents      INTEGER NOT NULL,
  title      TEXT NOT NULL,
  shares     TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  deleted    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS expenses_group ON expenses (group_id, id);

CREATE TABLE IF NOT EXISTS group_settles (
  request_id TEXT PRIMARY KEY,
  group_id   TEXT NOT NULL,
  debtor     TEXT NOT NULL,
  creditor   TEXT NOT NULL,
  cents      INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS group_settles_group ON group_settles (group_id);

CREATE TABLE IF NOT EXISTS stats (
  wallet   TEXT NOT NULL,
  day      INTEGER NOT NULL,
  block_id TEXT NOT NULL,
  views    INTEGER NOT NULL DEFAULT 0,
  clicks   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (wallet, day, block_id)
);

CREATE TABLE IF NOT EXISTS follows (
  follower   TEXT NOT NULL,
  wallet     TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (follower, wallet)
);
CREATE INDEX IF NOT EXISTS follows_wallet ON follows (wallet);

CREATE TABLE IF NOT EXISTS block_times (
  wallet     TEXT NOT NULL,
  block_id   TEXT NOT NULL,
  first_seen INTEGER NOT NULL,
  PRIMARY KEY (wallet, block_id)
);

CREATE TABLE IF NOT EXISTS reviews (
  wallet     TEXT NOT NULL,
  block_id   TEXT NOT NULL,
  buyer      TEXT NOT NULL,
  receipt_id INTEGER NOT NULL,
  stars      INTEGER NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  reply      TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (wallet, block_id, buyer)
);

CREATE TABLE IF NOT EXISTS name_cache (
  wallet TEXT PRIMARY KEY,
  label  TEXT NOT NULL,
  at     INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS kv (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);
`;

/** Columns added after the first version. Each is added once; existing data is kept. */
const COLUMNS: [table: string, column: string, definition: string][] = [
  ["pending_notes", "private", "INTEGER NOT NULL DEFAULT 0"],
  ["pending_notes", "anonymous", "INTEGER NOT NULL DEFAULT 0"],
  ["notes", "private", "INTEGER NOT NULL DEFAULT 0"],
  ["notes", "anonymous", "INTEGER NOT NULL DEFAULT 0"],
  ["pages", "show_earnings", "INTEGER NOT NULL DEFAULT 0"],
  ["deal_notes", "file_id", "TEXT"],
  ["pages", "listed", "INTEGER NOT NULL DEFAULT 1"],
  ["pages", "auto_thanks", "TEXT NOT NULL DEFAULT ''"],
  ["pages", "receive_qusdc", "INTEGER NOT NULL DEFAULT 0"],
  ["group_members", "nick", "TEXT NOT NULL DEFAULT ''"],
];

function migrate(d: DatabaseSync) {
  for (const [table, column, definition] of COLUMNS) {
    const has = (d.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some((c) => c.name === column);
    if (!has) d.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
  // what moved in each transaction the product took part in, read from the chain (activity.ts)
  d.exec(`CREATE TABLE IF NOT EXISTS traces (
    tx_hash  TEXT PRIMARY KEY,
    status   TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    block    INTEGER,
    time     INTEGER
  );
  CREATE INDEX IF NOT EXISTS traces_status ON traces (status);
  CREATE TABLE IF NOT EXISTS moves (
    tx_hash  TEXT NOT NULL,
    idx      INTEGER NOT NULL,
    sender   TEXT NOT NULL,
    receiver TEXT NOT NULL,
    token    TEXT NOT NULL,
    amount   TEXT NOT NULL,
    PRIMARY KEY (tx_hash, idx)
  );
  CREATE INDEX IF NOT EXISTS moves_sender ON moves (sender);
  CREATE INDEX IF NOT EXISTS moves_receiver ON moves (receiver);
  CREATE TABLE IF NOT EXISTS holds (
    ref    TEXT NOT NULL,
    sender TEXT NOT NULL,
    until  INTEGER NOT NULL,
    PRIMARY KEY (ref, sender)
  );`);
  // connection addresses written before they were kept as fingerprints
  for (const table of ["trial_grants", "relay_log"]) {
    const raw = d.prepare(`SELECT DISTINCT ip FROM ${table} WHERE ip NOT LIKE 'h:%' AND ip != 'unvouched'`).all() as { ip: string }[];
    const set = d.prepare(`UPDATE ${table} SET ip = ? WHERE ip = ?`);
    for (const { ip } of raw) set.run(ipKey(ip), ip);
  }
}

let instance: DatabaseSync | undefined;

export function db(): DatabaseSync {
  if (!instance) {
    mkdirSync(env.dataDir, { recursive: true });
    instance = new DatabaseSync(join(env.dataDir, "app.sqlite"));
    instance.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
    instance.exec(SCHEMA);
    migrate(instance);
  }
  return instance;
}

export const now = () => Math.floor(Date.now() / 1000);
