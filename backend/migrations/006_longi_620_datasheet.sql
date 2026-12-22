-- LONGi LR8-66HGD-620M menurut datasheet resmi LONGi LR8-66HGD 595-625M (20240705V03).
-- Nilai lama (32,2 kg, -0,254 %/C, sekring 30 A) tidak sama dengan datasheet itu.
UPDATE studio_pv_modules
SET weight_kg = 33.5, temp_coeff_voc = -0.23, max_series_fuse = 35, cell_type = 'HPDC N-Type',
    source_ref = 'Datasheet LONGi LR8-66HGD 595-625M (20240705V03)', updated_at = NOW()
WHERE id = 'longi-lr8-66hgd-620' AND is_builtin;

-- Nama klien lain tidak boleh tampil sebagai sumber data.
UPDATE studio_inverters
SET source_ref = 'Datasheet Huawei SUN2000-150K-MG0 (2024)', updated_at = NOW()
WHERE id = 'huawei-sun2000-150k-mg0' AND source_ref LIKE '%Mas Silueta%';
