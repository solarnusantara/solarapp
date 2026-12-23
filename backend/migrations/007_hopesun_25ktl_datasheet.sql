-- hopeSun 25KTL, "hopeSun 8-33KTL PV Grid-tied Inverter Datasheet V2.9", page 2:
-- 40 A max. input current on each of the 2 MPPTs (80 A in total, was 30) and 98.30 % European
-- efficiency (was 98.10, the value of the 8-22KTL models).
UPDATE studio_inverters
   SET max_dc_current_a = 80, euro_efficiency_pct = 98.3, updated_at = now()
 WHERE id = 'hopewind-hopesun-25ktl' AND is_builtin;
