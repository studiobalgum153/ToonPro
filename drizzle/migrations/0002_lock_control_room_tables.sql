DROP POLICY IF EXISTS settings_all ON public.settings;
DROP POLICY IF EXISTS licenses_all ON public.licenses;
DROP POLICY IF EXISTS devices_all ON public.devices;
DROP POLICY IF EXISTS coupons_all ON public.engine_coupons;
DROP POLICY IF EXISTS engines_admin_all ON public.engines;
DROP POLICY IF EXISTS engines_read_all ON public.engines;

CREATE POLICY engines_admin_only ON public.engines FOR ALL TO authenticated
  USING ((select public.is_admin())) WITH CHECK ((select public.is_admin()));

CREATE POLICY engine_coupons_admin_only ON public.engine_coupons FOR ALL TO authenticated
  USING ((select public.is_admin())) WITH CHECK ((select public.is_admin()));

ALTER TABLE public.engine_access_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY engine_access_codes_admin_only ON public.engine_access_codes FOR ALL TO authenticated
  USING ((select public.is_admin())) WITH CHECK ((select public.is_admin()));