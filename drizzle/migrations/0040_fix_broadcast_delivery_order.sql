CREATE OR REPLACE FUNCTION public.prepare_announcement_timestamps()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'published' THEN
    NEW.published_at := COALESCE(NEW.published_at, now());
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.prepare_announcement_timestamps() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.deliver_announcement_notifications()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'published' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'published') THEN
    INSERT INTO public.notifications (recipient_id, announcement_id, notification_type, title, body, href)
    SELECT DISTINCT ur.user_id, NEW.id, 'announcement', NEW.title, left(NEW.body, 500), '/dashboard'
    FROM public.user_roles ur
    WHERE ur.role::text = ANY(NEW.audience_roles)
    ON CONFLICT (recipient_id, announcement_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.deliver_announcement_notifications() FROM PUBLIC, anon, authenticated;
DROP TRIGGER announcements_deliver_notifications ON public.announcements;
CREATE TRIGGER announcements_prepare_timestamps BEFORE INSERT OR UPDATE ON public.announcements
FOR EACH ROW EXECUTE FUNCTION public.prepare_announcement_timestamps();
CREATE TRIGGER announcements_deliver_notifications AFTER INSERT OR UPDATE ON public.announcements
FOR EACH ROW EXECUTE FUNCTION public.deliver_announcement_notifications();