-- Sungrow SG125HX menurut datasheet resmi Sungrow SG125HX Version 13 (2022).
-- Nilai lama milik unit 400 V: tegangan AC, tegangan DC, jendela MPPT, arus AC, efisiensi, ukuran dan berat tidak sama
-- dengan datasheet itu. SG125HX keluar di 800 V (680 sampai 880 V), jadi butuh trafo untuk sambungan 400 V.
UPDATE studio_inverters
SET ac_voltage = '800 Vac 3-Ph', max_ac_current_a = 90.2, max_dc_voltage_v = 1500, mppt_min_v = 500, mppt_max_v = 1500,
    nominal_dc_voltage_v = 1160, max_efficiency_pct = 99, euro_efficiency_pct = 98.7, dim_w_mm = 916, dim_h_mm = 690,
    dim_d_mm = 340, weight_kg = 75, source_ref = 'Datasheet Sungrow SG125HX V13 (2022)', updated_at = NOW()
WHERE id = 'sungrow-sg125hx' AND is_builtin;
