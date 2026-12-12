-- Register verified Gemma 4 26B A4B IT with conservative caps matching its 16K TPM free tier.
-- Gemma 4 31B IT timed out (>15.5s) in live probes and is intentionally left disabled.
insert into public.eve_ai_model_limits(model, rpm, tpm, rpd)
values ('gemma-4-26b-a4b-it', 3, 16000, 100)
on conflict (model) do nothing;
