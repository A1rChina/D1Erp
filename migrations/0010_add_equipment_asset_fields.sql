-- Migration number: 0010    2026-06-09T07:30:00.000Z
-- Add asset-ledger fields for equipment master data

ALTER TABLE equipment ADD COLUMN asset_code TEXT;
ALTER TABLE equipment ADD COLUMN equipment_no TEXT;
ALTER TABLE equipment ADD COLUMN asset_subclass TEXT;
ALTER TABLE equipment ADD COLUMN brand_model TEXT;

UPDATE equipment
SET
    asset_code = COALESCE(asset_code, equipment_code),
    equipment_no = COALESCE(equipment_no, equipment_code),
    asset_subclass = COALESCE(asset_subclass, capacity),
    brand_model = COALESCE(brand_model, model);

CREATE UNIQUE INDEX IF NOT EXISTS idx_eq_asset_code ON equipment (asset_code) WHERE asset_code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_eq_equipment_no ON equipment (equipment_no) WHERE equipment_no IS NOT NULL;
