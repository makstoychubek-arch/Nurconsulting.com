-- GTIN: баркод WB и размер у каждого кода (владелец, 22 декабря 2026: «выйдет баркод, размер и GTIN каждого размера»)
alter table public.gtin_codes add column if not exists wb_barcode text not null default '';
alter table public.gtin_codes add column if not exists size text not null default '';
create index if not exists gtin_codes_barcode_idx on public.gtin_codes (cabinet_id, wb_barcode);
