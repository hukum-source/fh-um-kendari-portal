
CREATE OR REPLACE FUNCTION public.enforce_letter_issuer()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF NEW.status IN ('issued','revoked')
     AND (TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status OR NEW.recipient_name IS DISTINCT FROM OLD.recipient_name OR NEW.recipient_identifier IS DISTINCT FROM OLD.recipient_identifier OR NEW.signer_name IS DISTINCT FROM OLD.signer_name)
     AND NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'super_admin')) THEN
    RAISE EXCEPTION 'Only administrators can issue or revoke letters';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.enforce_letter_issuer() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS enforce_letter_issuer ON public.letters;
CREATE TRIGGER enforce_letter_issuer BEFORE INSERT OR UPDATE ON public.letters FOR EACH ROW EXECUTE FUNCTION public.enforce_letter_issuer();
