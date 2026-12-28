-- Disable authorization without deleting grants or audit history.
drop function if exists public.learning_pdf_until(text);
