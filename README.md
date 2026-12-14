# SOMA SMART

SOMA SMART is a free digital library for secondary school students in Tanzania. Students can browse and search published learning materials, preview PDFs and download resources. Administrators can sign in to upload, publish, unpublish and remove resources.

## Features

- Responsive home page, library, resource detail, about and contact pages.
- Database-backed categories, subjects, search, filters, sorting and pagination.
- Published-only public resource access and private document storage.
- PDF previews and free document downloads with download counts.
- Administrator sign-in, resource upload/replacement, cover-image management, publishing, deletion and taxonomy controls.
- Contact-message and resource-report inboxes, account-role management and administrator profile settings.
- Supabase PostgreSQL migrations, seed data, Row Level Security and storage policies.

## Technology

- React, TypeScript, Vite and React Router
- Supabase Authentication, PostgreSQL and Storage
- Lucide React icons

## Requirements

- Node.js 20.19+ or 22.12+
- npm
- A Supabase project

## Local setup

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env.local`.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` using your Supabase project's project URL and publishable/anon key.
4. Start the development server: `npm run dev`

The public pages render without Supabase credentials, but live library data and administrator features remain unavailable until configured. The service-role key must never be placed in frontend environment variables.
Set `VITE_CONTACT_EMAIL` to an official support address to enable the contact link; it is optional.

## Separate staging environment

Staging uses separate variable names and never falls back to the production values in `.env.local`.

1. Copy `.env.staging.example` to `.env.staging.local`.
2. Replace `VITE_STAGING_SUPABASE_URL` and `VITE_STAGING_SUPABASE_ANON_KEY` with the URL and publishable/anon key for the **SOMA SMART STAGING** project only. Set `VITE_STAGING_CONTACT_EMAIL` if needed.
3. Run `npm run dev:staging` for local staging-mode development.
4. Run `npm run build:staging` to build staging assets. To serve the built staging site locally, run `npm run preview:staging`.

The normal `npm run dev` and `npm run build` commands continue to use `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_CONTACT_EMAIL`. `.env.staging.local` is ignored by Git (`*.local`); do not put production credentials in `.env.staging.local` or commit either local environment file. Only a publishable/anon key belongs in frontend configuration.

## Staging-only migration checklist

**No migration is run automatically by these commands. Do not run this checklist against production.**

1. Confirm the Supabase Dashboard project name and project reference are for **SOMA SMART STAGING**. Compare the project reference in the staging URL; stop if it matches production.
2. Inspect staging data, schema, policies, Storage buckets, and migration history read-only before applying anything. Do not assume staging is empty.
3. Review the local migrations in filename order:
   - `202611040001_initial_schema.sql` — initial schema, policies, functions, Storage buckets, and seeds. The subject-seed comma syntax has been corrected in the local file. It also updates bucket settings on conflict. Confirm migration history before deployment and never replay it if already recorded as applied.
   - `202611080002_material_categories.sql` — inserts specialized categories, skipping exact-name conflicts.
   - `202612130001_add_literature_in_english_subject.sql` — inserts the A-Level subject, skipping exact `(name, academic_level)` conflicts. Check for case/whitespace variants and verify the unique constraint first.
4. Reconcile migration history against the files. If the initial migration is already applied, do not replay it; use reviewed forward-only corrective migrations only when required by the verified staging state.
5. Before any staging deployment, review the exact SQL and its effects on existing rows, policies, functions, indexes, and Storage configuration. Obtain approval before applying each required migration.
6. If approved, apply only to the confirmed staging project, one migration at a time. Verify each result read-only before proceeding, then test RLS with anon/student/admin sessions and verify Storage access and application flows.
7. Keep production credentials and project untouched. Production migration or deployment requires separate review and approval after staging sign-off.

## First administrator

1. In Supabase Authentication, create the first user from the Supabase dashboard. Public user registration is not part of this application.
2. Find that user's UUID in Authentication → Users.
3. Confirm that a profile row already exists for that exact UUID:

   ```sql
   select id, role
   from public.profiles
   where id = 'AUTH_USER_UUID';
   ```

   If no row is returned, stop and investigate before granting access. The login flow does not create or promote profiles; existing Auth users without a profile require a separately reviewed repair.
4. Only after verifying the account and existing profile, grant the role to that specific account:

   ```sql
   update public.profiles
   set role = 'admin'
   where id = 'AUTH_USER_UUID';
   ```

5. Sign in at `/admin/login`.

The auth trigger creates new profile rows with the non-privileged `student` role. Administrator access is checked through the database-backed `is_admin()` function, which reads the trusted profile role; user-editable Auth metadata is not an authorization source. Only an existing administrator can change other users' roles through the protected database function.

## Backend and source-data audit

Supabase is the only backend used by the website. Authentication, PostgreSQL, private Storage, resource downloads, reports, contact messages and administrator operations all use Supabase. The repository contains no Appwrite SDK or Appwrite Function implementation.

Two optional, read-only scripts remain for auditing the historical Appwrite source before any separate data migration: `scripts/inspect-categories-perms.mjs` and `scripts/verify-is-active.mjs`. They are not used by the website. If needed, provide `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID`, `APPWRITE_API_KEY` and `APPWRITE_DATABASE_ID` in a local terminal session only; never commit or print credential values. The scripts do not modify Appwrite data. No Appwrite cloud project, records, files or deployed Functions have been changed by this repository cleanup.

## Storage and access

- The migration creates private `documents` and `covers` buckets with 50 MiB and 5 MiB limits, respectively.
- Resource documents and cover images are stored outside PostgreSQL. Signed file and image URLs are short-lived.
- Public database reads and file reads are limited to published resources. Drafts and all write operations require the administrator role.
- Contact messages and resource reports are rate-limited using client IP headers supplied by the Supabase API gateway. Confirm that `cf-connecting-ip` or `x-real-ip` is available in your deployment; submissions fail explicitly when the source cannot be verified.
- PDFs are rendered with PDF.js using page navigation and zoom controls; DOCX and PPTX files are offered as downloads.
- Browser signature checks complement, but do not replace, server-side storage policies. For a public production deployment requiring malware scanning or deeper document-signature inspection, put uploads behind a trusted server/edge function.

## Commands

- `npm run dev` — local development
- `npm run dev:staging` — local development with staging-only Supabase settings
- `npm run build` — TypeScript project build and production bundle
- `npm run build:staging` — TypeScript project build and staging-mode bundle
- `npm run lint` — Oxlint
- `npm run preview` — preview the production bundle locally
- `npm run preview:staging` — preview the staging bundle locally

## Deployment

Deploy staging first using `npm run build:staging` and output directory `dist`; configure the staging-only variables in the staging host environment and add that staging hostname to Supabase Authentication's allowed redirect URLs. Apply only migrations reviewed and approved for the confirmed staging project. Production deployment, migration, and account bootstrap require separate approval.

The frontend uses only the Supabase publishable/anon key. Row Level Security and Storage policies are the authorization boundary; never expose a Supabase service-role key.
# soma-smart
