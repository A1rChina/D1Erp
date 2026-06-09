-- Migration number: 0007    2026-06-09T02:00:00.000Z
-- Add product_material_code column to material_product_bom table
ALTER TABLE material_product_bom ADD COLUMN product_material_code TEXT;

-- Backfill existing BOM data based on product names
UPDATE material_product_bom SET product_material_code = 'IC-CAB-028' WHERE product_name = '集成控制柜';
UPDATE material_product_bom SET product_material_code = 'EC-BOX-001' WHERE product_name = '标准电控箱';
UPDATE material_product_bom SET product_material_code = 'MC-BOX-002' WHERE product_name = '微型控制箱';
UPDATE material_product_bom SET product_material_code = 'IC-CAB-029' WHERE product_name = '高压连接线束';
UPDATE material_product_bom SET product_material_code = 'SCREW-M4-50' WHERE product_name = 'M4×50不锈钢螺丝';
