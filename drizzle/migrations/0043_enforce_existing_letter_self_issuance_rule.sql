CREATE OR REPLACE FUNCTION public.enforce_letter_issuer() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public AS $function$
DECLARE actor public.profiles%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF NEW.status IN ('issued','revoked') AND (TG_OP='INSERT' OR NEW.status IS DISTINCT FROM OLD.status OR NEW.recipient_name IS DISTINCT FROM OLD.recipient_name OR NEW.recipient_identifier IS DISTINCT FROM OLD.recipient_identifier OR NEW.signer_name IS DISTINCT FROM OLD.signer_name) THEN
    IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin')) THEN RAISE EXCEPTION 'Only administrators can issue or revoke letters'; END IF;
    SELECT * INTO actor FROM public.profiles WHERE user_id=auth.uid();
    IF (coalesce(btrim(actor.display_name),'')<>'' AND lower(btrim(NEW.recipient_name))=lower(btrim(actor.display_name))) OR (coalesce(btrim(NEW.recipient_identifier),'')<>'' AND lower(btrim(NEW.recipient_identifier)) IN (lower(btrim(actor.nim)),lower(btrim(actor.nidn)))) THEN
      RAISE EXCEPTION 'Anda tidak dapat menerbitkan surat untuk diri sendiri.';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;