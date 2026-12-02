ALTER TABLE billing_profiles ADD COLUMN country TEXT NOT NULL DEFAULT '';
ALTER TABLE billing_profiles ADD COLUMN phone_e164 TEXT NOT NULL DEFAULT '';
ALTER TABLE billing_profiles ADD COLUMN address_line1 TEXT NOT NULL DEFAULT '';
ALTER TABLE billing_profiles ADD COLUMN address_line2 TEXT NOT NULL DEFAULT '';
ALTER TABLE billing_profiles ADD COLUMN city TEXT NOT NULL DEFAULT '';
ALTER TABLE billing_profiles ADD COLUMN state TEXT NOT NULL DEFAULT '';
ALTER TABLE billing_profiles ADD COLUMN postal_code TEXT NOT NULL DEFAULT '';

UPDATE billing_profiles SET address_line1 = address WHERE address_line1 = '';