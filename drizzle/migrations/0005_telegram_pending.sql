CREATE TABLE public.telegram_pending (
  code text PRIMARY KEY,
  chat_id bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.telegram_pending TO service_role;
ALTER TABLE public.telegram_pending ENABLE ROW LEVEL SECURITY;