-- Purpose: record when an inquiry message was opened by the other party.
-- Safe to re-run.

alter table public.inquiry_messages
  add column if not exists read_at timestamptz;

comment on column public.inquiry_messages.read_at is
  'When the other party opened the thread and this message was marked read. Null if unread, or read before this column existed.';
