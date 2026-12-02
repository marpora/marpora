-- Split live feedback by kind so lists can show "lost" and "too fast" without reading bodies.
ALTER TABLE records ADD COLUMN lost INTEGER NOT NULL DEFAULT 0;
ALTER TABLE records ADD COLUMN fast INTEGER NOT NULL DEFAULT 0;
UPDATE records SET
  lost = (SELECT COUNT(*) FROM json_each(records.body, '$.signals') WHERE json_extract(value, '$.kind') = 'lost'),
  fast = (SELECT COUNT(*) FROM json_each(records.body, '$.signals') WHERE json_extract(value, '$.kind') = 'fast');
