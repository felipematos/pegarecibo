CREATE TABLE public.telegram_links (
  user_id uuid PRIMARY KEY,
  link_code text NOT NULL UNIQUE,
  chat_id bigint UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.telegram_links TO authenticated;
GRANT ALL ON public.telegram_links TO service_role;
ALTER TABLE public.telegram_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own link" ON public.telegram_links FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE TABLE public.telegram_updates (
  update_id bigint PRIMARY KEY,
  payload jsonb NOT NULL,
  processed_at timestamptz,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.telegram_updates TO service_role;
ALTER TABLE public.telegram_updates ENABLE ROW LEVEL SECURITY;