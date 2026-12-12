-- Register verified Gemini 3.1 Flash Lite free-tier limits for server-side fallback routing.
insert into public.eve_ai_model_limits(model, rpm, tpm, rpd)
values ('gemini-3.1-flash-lite', 15, 250000, 500)
on conflict (model) do nothing;
