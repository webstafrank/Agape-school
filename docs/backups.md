# Backups and restore

Everything the school cannot recreate is in the PostgreSQL database: accounts, results, invoices,
payments, receipts, expenses, enquiries. Photos and videos are in Cloudinary and Google Photos,
and are **not** covered here.

There are two copies, because each covers a failure the other does not:

| Copy | Covers | Does not cover |
|---|---|---|
| Railway backups (automatic, daily) | a bad migration, a mistake in the data | losing the Railway project or account; wiping the volume deletes its backups too |
| A file you download (monthly, and before each term's invoicing) | all of the above | anything entered since you took it |

With daily backups, a restore can lose up to one day of entries. If that is too much once fees are
live, look at Railway's point-in-time recovery.

**A backup holds children's records and family finances.** Keep files encrypted, never in this
repo, in email or on a shared computer.

## Before launch, once

- [ ] Railway > the Postgres service > **Backups** tab: Daily, Weekly and Monthly are all on. They start
      on only for databases created in a Pro or Enterprise workspace; on other plans switch them on.
      Railway keeps them 6, 27 and 89 days.
- [ ] Take a file copy and prove it restores (both sections below).
- [ ] An uptime monitor watches `https://<api-domain>/api/ready/` and alerts someone who will act.
      It answers 200 when the database works and 503 when it does not.
- [ ] Two people can open Railway, and both know where the encrypted files and their passphrase are.

## Before every deploy with a migration

Postgres service > **Backups** > create a manual backup. Railway keeps at most 10 manual ones, so
delete old ones when it refuses.

## Take a file copy

You need `gpg` and the PostgreSQL command-line tools, the same major version as the server or newer
(`pg_dump --version`). Pick a quiet time, when nobody is entering anything.

1. Postgres service > Settings > Networking: turn on **Public Access**. Copy `DATABASE_PUBLIC_URL`
   from the Variables tab.
2. From the repo root run `backend/bin/backup-db`. Paste the address when it asks, then choose a
   passphrase. **Without the passphrase the backup cannot be opened by anyone.**
3. It must end with `BACKUP SAVED:` and the file's name. Anything else means there is no backup.
4. Turn Public Access off again.

Keep both files it wrote, together: the `.dump.gpg` (encrypted) and its `.counts` (only the number
of rows in each table). Nothing unencrypted is written to your disk.

## Prove it restores

A backup nobody has restored is a guess. Do this before launch and once a term. It needs the
backend set up as in the README, on the deployed version of the code, and a PostgreSQL server on
your own computer, the same major version as production or newer. From the repo root, with your own
file name, user and password:

```bash
backend/bin/test-restore ~/agape-2027-01-31-180000.dump.gpg postgres://USER:PASSWORD@localhost:5432
```

It restores into a throwaway local database, compares the rows in every table, asks the app to
check the tables and the fee records, and deletes the throwaway. It refuses any server but your own
computer. It must end with `RESTORE PROVEN`.

To test a Railway backup instead: the menu on its row > **Restore into new service**, then **Deploy**.
Turn on Public Access on the new copy only, and run
`psql "<the copy's DATABASE_PUBLIC_URL>" -X -A -t -f backend/bin/table-counts.sql`. Compare
it with the `.counts` file of your last file copy: the same tables, and similar or higher numbers. Then delete the copy and its volume; they are billed.

## Restore production

This replaces live data. Two people should agree on it first.

1. **Stop entries.** Tell the bursar, teachers and admins, and write down the time.
2. **Did a deploy cause the damage? Then deal with the code first.** The backend applies its migrations every
   time it starts, so the bad version would damage the restored data again. In Railway, turn off
   automatic deploys for the backend and roll it back to the last good deployment. Do not deploy the
   bad version again until it is fixed.
3. Make a manual backup of the current state, even if it is damaged.
4. Postgres service > **Backups** > pick a date from before the damage > **Restore**. Railway stages the
   change: review it, then press **Deploy**. The old volume stays in the project, unmounted, so this
   can be undone.

   With only a file copy: create a new Railway Postgres, turn on its Public Access, and load the file
   into it from a `bash` terminal. Run the first line alone; it waits for you to paste the new database's address:

   ```bash
   read -rs NEW_DB
   ```

   ```bash
   (set -o pipefail; gpg --decrypt FILE.dump.gpg | pg_restore --no-owner --no-acl --exit-on-error --dbname="$NEW_DB") && echo LOADED
   ```

   Without `LOADED`, stop: delete that database and start again with a new one. With it, set the backend's
   `DATABASE_URL` to the new database, **review and Deploy that change** (a restart alone keeps the
   old database), and turn Public Access off.
5. **Check the backend before anyone enters anything:**
   - Its latest deployment shows the good commit from step 2. If Railway built the bad one, go back to step 2.
   - It is using the restored data: something entered after the backup date must be **missing**. If it
     is still there, the backend is on the old database.
   - `/api/ready/` returns 200, and an admin and the bursar can sign in.
6. **Re-enter lost finance records before any new ones** (next section).
7. Redo removals made since the backup. Gallery photos taken down (a parent may have withdrawn consent)
   and accounts switched off come back with the old data, and passwords changed since then are the old
   ones again.
8. Turn automatic deploys back on once the code is fixed.

### Re-entering lost finance records

Invoice, receipt and voucher numbers continue from the restored data. A new payment entered too early
gets a number already printed on another family's receipt. Records cannot be deleted, so work slowly:

1. **Accounts and setup first:** students, their classes, fee items, term fees and optional items added or
   changed since the backup.
2. **Were any invoices lost? Stop and call the developer.** Do not press Generate. It numbers all missing
   students at once in class order, which may not match the printed numbers, and it leaves out
   discounts and adjustments. The developer can issue them one student at a time in the printed order
   (`POST /api/finance/invoices/generate/` with `student`), then add each discount and adjustment line, and
   compare number and total with the printed invoice.
3. **Payments**, in receipt-number order.
4. **Expenses**, in voucher-number order.

For each payment and expense:

- Enter the **original date**. The year in its number comes from it.
- Compare the new number with the printed one before going on. **At the first difference, stop** and
  call the developer: every number after it would be wrong too.
- If it had been voided, enter it anyway (it used up a number) and void it **immediately**, before the next
  one. Its corrected replacement often has the same M-Pesa or bank code, which is refused until then.
