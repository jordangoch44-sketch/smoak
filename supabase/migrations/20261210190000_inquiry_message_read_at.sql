-- When the other person opens a thread, stamp the messages they just read.
-- Safe to re-run. Existing rows stay null; we do not invent a past open time.

alter table public.inquiry_messages
  add column if not exists read_at timestamptz;

comment on column public.inquiry_messages.read_at is
  'When the other party opened the thread and this message was marked read. Null if unread, or read before this column existed.';
